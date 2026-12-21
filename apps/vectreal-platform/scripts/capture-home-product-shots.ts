/**
 * Captures the home page's library band: one tall still per theme and width,
 * three real dashboard screens stacked top to bottom, which the band pans down
 * as the page scrolls (`library-band.tsx`).
 *
 *   1. a project, its folders and its scenes
 *   2. the organization's members, each with a role
 *   3. one scene of that project
 *
 * Run via: pnpm nx run vectreal-platform:capture-product-shots
 *
 * Needs the dev server (`pnpm nx dev vectreal-platform`) and the local
 * Supabase stack. It builds its own data first: a capture owner and three
 * teammates, their organization on the plan that has roles, a project with
 * folders, and three scenes saved from the sample models through the
 * Publisher, so their thumbnails are the ones a save renders. Run again, it
 * reuses what is there.
 *
 * It refuses any app, database or Supabase address other than localhost.
 * These frames are shown to every visitor, so what is in them has to be data
 * made to be looked at, and production data never is. The environment file it
 * reads also names the hosted stacks; nothing here reads those.
 */
import { randomBytes } from 'node:crypto'
import { mkdir } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { chromium, type Browser, type Page } from '@playwright/test'
import { createClient } from '@supabase/supabase-js'
import { SCENE_THUMBNAIL_FILENAME } from '@vctrl/core'
import postgres from 'postgres'
import sharp from 'sharp'

import { CONSENT_POLICY_VERSION } from '../app/constants/consent-policy'
import { RECOMMENDED_UPGRADE } from '../app/constants/plan-config'
import {
	CONSENT_COOKIE_NAME,
	encodeConsentCookieValue
} from '../app/lib/consent/consent-cookie'
import {
	THEME_COOKIE_NAME,
	type ThemeMode
} from '../app/lib/theme/theme-cookie'

const scriptDir = path.dirname(fileURLToPath(import.meta.url))
const OUTPUT_DIR = path.resolve(scriptDir, '../app/assets/home/product')

const BASE_URL = process.env.CAPTURE_BASE_URL ?? 'http://localhost:4200'

/*
  Each screen at 2x. Desktop is the 16:10 frame the band shows at the width it
  renders; phone is a phone's viewport, so its labels read at phone size.
*/
const WIDTHS = {
	desktop: { width: 1200, height: 750 },
	phone: { width: 390, height: 844 }
} as const
type Width = keyof typeof WIDTHS
const SCALE = 2

const THEMES: Exclude<ThemeMode, 'system'>[] = ['light', 'dark']

/*
  The organization the frames show. `example.test` cannot receive mail, and
  the names are made up for the shot.
*/
const OWNER = { email: 'capture-owner@example.test', name: 'Mara Lindgren' }
const TEAMMATES = [
	{ email: 'capture-admin@example.test', name: 'Jonas Weber', role: 'admin' },
	{ email: 'capture-member@example.test', name: 'Aiko Tanaka', role: 'member' },
	{ email: 'capture-viewer@example.test', name: 'Luca Romano', role: 'member' }
] as const
const ORGANIZATION = 'Home & Living'
const PROJECT = 'Spring collection'
const FOLDERS = ['Chairs', 'Lighting', 'Campaign pages']
/** Sample buttons in the Publisher, and the name each scene is saved under. */
const SCENES = [
	{ sample: /^Sheen Chair/, name: 'Lounge chair' },
	{ sample: /^Toy Car/, name: 'Toy car' },
	{ sample: /^Rocket/, name: 'Rocket lamp' }
]
/** The scene the third frame opens. */
const FEATURED_SCENE = SCENES[0].name

function assertLocal(label: string, url: string | undefined): string {
	if (!url) throw new Error(`${label} is not set.`)
	const { hostname } = new URL(url)
	if (!['localhost', '127.0.0.1', '[::1]'].includes(hostname)) {
		throw new Error(
			`Refusing ${label} on ${hostname}: the library band is captured from a local stack only.`
		)
	}
	return url
}

interface Seeded {
	password: string
	organizationId: string
	projectId: string
}

/**
 * The organization, its people and its project, made or found. The owner's
 * password is new on every run and never written out.
 */
async function seed(): Promise<Seeded> {
	const supabaseUrl = assertLocal('SUPABASE_URL', process.env.SUPABASE_URL)
	const databaseUrl = assertLocal('DATABASE_URL', process.env.DATABASE_URL)
	const secret = process.env.SUPABASE_SECRET_KEY
	if (!secret) throw new Error('SUPABASE_SECRET_KEY is not set.')

	const admin = createClient(supabaseUrl, secret, {
		auth: { persistSession: false, autoRefreshToken: false }
	})
	const password = randomBytes(18).toString('base64url')
	const { data: listed, error: listError } = await admin.auth.admin.listUsers({
		perPage: 1000
	})
	if (listError) throw listError
	const authUserId = async (email: string, withPassword?: string) => {
		const found = listed.users.find((user) => user.email === email)
		if (found) {
			if (withPassword) {
				const { error } = await admin.auth.admin.updateUserById(found.id, {
					password: withPassword
				})
				if (error) throw error
			}
			return found.id
		}
		const { data, error } = await admin.auth.admin.createUser({
			email,
			password: withPassword ?? randomBytes(18).toString('base64url'),
			email_confirm: true
		})
		if (error) throw error
		return data.user.id
	}

	const sql = postgres(databaseUrl, { prepare: false, max: 1 })
	try {
		const people = [
			{
				...OWNER,
				role: 'owner' as const,
				id: await authUserId(OWNER.email, password)
			},
			...(await Promise.all(
				TEAMMATES.map(async (mate) => ({
					...mate,
					id: await authUserId(mate.email)
				}))
			))
		]
		for (const person of people) {
			await sql`
				insert into users (id, email, name, tos_accepted_at)
				values (${person.id}, ${person.email}, ${person.name}, now())
				on conflict (id) do update set name = excluded.name
			`
		}
		const owner = people[0]

		const [existingOrg] = await sql<{ id: string }[]>`
			select id from organizations where owner_id = ${owner.id} and name = ${ORGANIZATION}
		`
		const organizationId =
			existingOrg?.id ??
			(
				await sql<{ id: string }[]>`
					insert into organizations (name, owner_id) values (${ORGANIZATION}, ${owner.id})
					returning id
				`
			)[0].id
		for (const person of people) {
			await sql`
				insert into organization_memberships (user_id, organization_id, role)
				values (${person.id}, ${organizationId}, ${person.role})
				on conflict (user_id, organization_id) do update set role = excluded.role
			`
		}
		// The plan with roles, so the members list carries no upgrade prompt.
		const plan = RECOMMENDED_UPGRADE.free
		if (!plan) throw new Error('No plan above Free in plan-config.')
		await sql`
			insert into org_subscriptions (organization_id, plan, billing_state)
			values (${organizationId}, ${plan}, 'active')
			on conflict (organization_id) do update
			set plan = excluded.plan, billing_state = excluded.billing_state
		`

		const [existingProject] = await sql<{ id: string }[]>`
			select id from projects where organization_id = ${organizationId} and name = ${PROJECT}
		`
		const projectId =
			existingProject?.id ??
			(
				await sql<{ id: string }[]>`
					insert into projects (organization_id, name) values (${organizationId}, ${PROJECT})
					returning id
				`
			)[0].id
		for (const folder of FOLDERS) {
			await sql`
				insert into scene_folders (project_id, name, owner_id)
				select ${projectId}, ${folder}, ${owner.id}
				where not exists (
					select 1 from scene_folders where project_id = ${projectId} and name = ${folder}
				)
			`
		}
		return { password, organizationId, projectId }
	} finally {
		await sql.end()
	}
}

async function savedSceneNames(projectId: string): Promise<Set<string>> {
	const sql = postgres(assertLocal('DATABASE_URL', process.env.DATABASE_URL), {
		prepare: false,
		max: 1
	})
	try {
		const rows = await sql<{ name: string }[]>`
			select distinct scenes.name
			from scenes
			join scene_settings on scene_settings.scene_id = scenes.id
			join scene_assets on scene_assets.scene_settings_id = scene_settings.id
			join assets on assets.id = scene_assets.asset_id
			where scenes.project_id = ${projectId}
				and assets.name = ${SCENE_THUMBNAIL_FILENAME}
		`
		return new Set(rows.map((row) => row.name))
	} finally {
		await sql.end()
	}
}

async function sceneId(projectId: string, name: string): Promise<string> {
	const sql = postgres(assertLocal('DATABASE_URL', process.env.DATABASE_URL), {
		prepare: false,
		max: 1
	})
	try {
		const [row] = await sql<{ id: string }[]>`
			select id from scenes where project_id = ${projectId} and name = ${name}
			order by updated_at desc limit 1
		`
		if (!row) throw new Error(`No scene "${name}" was saved.`)
		return row.id
	} finally {
		await sql.end()
	}
}

type Session = Awaited<
	ReturnType<Awaited<ReturnType<Browser['newContext']>>['storageState']>
>

async function signIn(browser: Browser, password: string): Promise<Session> {
	const context = await browser.newContext()
	try {
		const page = await context.newPage()
		await page.goto(`${BASE_URL}/sign-in`)
		await page.locator('#email').fill(OWNER.email)
		await page.locator('#password').fill(password)
		await page.locator('button[type="submit"]').click()
		await page.waitForURL(/\/dashboard/)
		return await context.storageState()
	} finally {
		await context.close()
	}
}

async function newContext(
	browser: Browser,
	session: Session,
	theme: Exclude<ThemeMode, 'system'>,
	width: Width
) {
	const context = await browser.newContext({
		viewport: WIDTHS[width],
		deviceScaleFactor: SCALE,
		colorScheme: theme,
		reducedMotion: 'reduce',
		storageState: session
	})
	const { hostname } = new URL(BASE_URL)

	// tsx compiles this file keeping function names, which wraps each named
	// helper in `__name()`. Functions sent into the page carry those calls, and
	// the page has no `__name`, so it is given a no-op one.
	await context.addInitScript('window.__name = (fn) => fn')

	// Consent decided (necessary only) so no banner sits over the frame, and the
	// theme set the way the site's own toggle sets it.
	await context.addCookies([
		{
			name: CONSENT_COOKIE_NAME,
			value: encodeConsentCookieValue({
				version: CONSENT_POLICY_VERSION,
				choices: {
					necessary: true,
					functional: false,
					analytics: false,
					marketing: false
				}
			}),
			domain: hostname,
			path: '/'
		},
		{ name: THEME_COOKIE_NAME, value: theme, domain: hostname, path: '/' }
	])
	return context
}

/**
 * Each scene saved from its sample through the Publisher, into the project,
 * the way anyone saves one: the save renders the thumbnail the dashboard
 * shows. A scene already saved with a thumbnail is left as it is.
 */
async function saveScenes(
	browser: Browser,
	session: Session,
	projectId: string
) {
	const saved = await savedSceneNames(projectId)
	const context = await newContext(browser, session, 'light', 'desktop')
	try {
		for (const scene of SCENES) {
			if (saved.has(scene.name)) continue
			console.log(`  saving ${scene.name}`)
			const page = await context.newPage()
			await page.goto(`${BASE_URL}/publisher`)
			await page.getByRole('button', { name: scene.sample }).click()
			await page.locator('canvas').first().waitFor({ state: 'visible' })
			await page
				.getByText('Preparing the scene')
				.waitFor({ state: 'hidden', timeout: 120_000 })

			await page
				.getByRole('button', { name: 'Toggle save location picker' })
				.click()
			// The first picker is the project; it shows the only one already chosen.
			const projectPicker = page.getByRole('combobox').first()
			if ((await projectPicker.textContent())?.trim() !== PROJECT) {
				await projectPicker.click()
				await page.getByRole('option', { name: PROJECT }).click()
			}

			// The scene's name is a button in the header that turns into a field.
			await page
				.locator('header button')
				.filter({ hasText: /\S/ })
				.first()
				.click()
			await page.keyboard.press('ControlOrMeta+a')
			await page.keyboard.type(scene.name)
			await page.keyboard.press('Enter')

			// A saved scene opens at its own address.
			await page.getByRole('button', { name: 'Save', exact: true }).click()
			await page.waitForURL(/\/publisher\/[0-9a-f-]{36}/, { timeout: 120_000 })
			await page.waitForLoadState('networkidle')
			await page.close()
		}
	} finally {
		await context.close()
	}
	const now = await savedSceneNames(projectId)
	const missing = SCENES.filter((scene) => !now.has(scene.name))
	if (missing.length)
		throw new Error(
			`Saved without a thumbnail: ${missing.map((scene) => scene.name).join(', ')}.`
		)
}

/*
  Chromium refuses a screenshot ("Unable to capture screenshot") while the page
  has no frame to give, such as mid-navigation: the dashboard can revalidate or
  refresh its session just after it loads. Each attempt waits for the page to
  settle and for a painted frame first.
*/
async function screenshot(page: Page): Promise<Buffer> {
	for (let attempt = 1; ; attempt++) {
		await page.waitForLoadState('networkidle')
		// Thumbnails load lazily, after the network has gone quiet once, so every image in view is waited for.
		await page.waitForFunction(
			() =>
				[...document.images]
					.filter((image) => {
						const box = image.getBoundingClientRect()
						return (
							box.bottom > 0 &&
							box.top < window.innerHeight &&
							getComputedStyle(image).visibility !== 'hidden'
						)
					})
					.every((image) => image.complete && image.naturalWidth > 0),
			null,
			{ timeout: 20_000 }
		)
		await page.evaluate(
			() => new Promise((resolve) => requestAnimationFrame(resolve))
		)
		try {
			return await page.screenshot({ type: 'png', animations: 'disabled' })
		} catch (error) {
			if (attempt === 3)
				throw new Error(`Could not capture ${page.url()}`, { cause: error })
			console.log(`  screenshot of ${page.url()} failed, retrying`)
			await page.waitForTimeout(1500)
		}
	}
}

/** The three screens, top to bottom, as the band pans them. */
async function captureScreens(
	page: Page,
	seeded: Seeded,
	featuredSceneId: string
): Promise<Buffer[]> {
	const project = `${BASE_URL}/dashboard/projects/${seeded.projectId}`

	await page.goto(project)
	await page.getByRole('link', { name: FOLDERS[0] }).first().waitFor()
	const projectShot = await screenshot(page)

	await page.goto(
		`${BASE_URL}/dashboard/organizations/${seeded.organizationId}`
	)
	const members = page.getByRole('heading', { name: 'Members' })
	await members.waitFor()
	// The members are what this frame is for, below the organization's name: scrolled up to them, with the header's breadcrumb still in view.
	await members.evaluate((node) => {
		;(node as HTMLElement).style.scrollMarginTop = '6rem'
		node.scrollIntoView({ block: 'start' })
	})
	const membersShot = await screenshot(page)

	await page.goto(`${project}/${featuredSceneId}`)
	await page
		.getByText('Preparing the scene')
		.waitFor({ state: 'hidden', timeout: 120_000 })
	await page.waitForTimeout(2000)
	const sceneShot = await screenshot(page)

	return [projectShot, membersShot, sceneShot]
}

async function stack(shots: Buffer[], width: Width, theme: string) {
	const { width: w, height: h } = WIDTHS[width]
	const file = path.join(
		OUTPUT_DIR,
		`library-${width === 'phone' ? 'phone-' : ''}${theme}.webp`
	)
	await sharp({
		create: {
			width: w * SCALE,
			height: h * SCALE * shots.length,
			channels: 3,
			background: '#000'
		}
	})
		.composite(
			shots.map((input, index) => ({ input, left: 0, top: h * SCALE * index }))
		)
		.webp({ quality: 86 })
		.toFile(file)
	console.log(`  wrote ${path.relative(process.cwd(), file)}`)
}

async function main() {
	assertLocal('CAPTURE_BASE_URL', BASE_URL)
	await mkdir(OUTPUT_DIR, { recursive: true })

	const seeded = await seed()
	const browser = await chromium.launch()
	try {
		const session = await signIn(browser, seeded.password)
		await saveScenes(browser, session, seeded.projectId)
		const featuredSceneId = await sceneId(seeded.projectId, FEATURED_SCENE)
		for (const theme of THEMES) {
			for (const width of Object.keys(WIDTHS) as Width[]) {
				console.log(`${theme}, ${width}:`)
				const context = await newContext(browser, session, theme, width)
				const page = await context.newPage()
				await stack(
					await captureScreens(page, seeded, featuredSceneId),
					width,
					theme
				)
				await context.close()
			}
		}
	} finally {
		await browser.close()
	}
}

main().catch((error) => {
	console.error(error)
	process.exit(1)
})
