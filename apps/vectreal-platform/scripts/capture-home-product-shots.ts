/**
 * Captures the home page's library band: three frames per theme and width,
 * each cut from a real dashboard screen to the part its caption names, which
 * the band cross-fades as the page scrolls (`library-band.tsx`).
 *
 *   1. projects: a project's header and its folders and scenes
 *   2. team: the organization's members, each with a role
 *   3. scene: one scene, live, beside its publishing and details
 *
 * Run via: pnpm nx run vectreal-platform:capture-product-shots
 *
 * Needs the dev server (`pnpm nx dev vectreal-platform`) and the local
 * Supabase stack. It builds its own data first: a capture owner and seven
 * teammates, their organization on the plan that has roles, a project with
 * folders, and three scenes saved from the sample models through the
 * Publisher, so their thumbnails are the ones a save renders, two of them
 * published. Run again, it reuses what is there.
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

import {
	chromium,
	type Browser,
	type Locator,
	type Page
} from '@playwright/test'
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
  Each frame at 2x. Desktop is the narrowest width that keeps the scene page's
  two columns, so its labels are as large as they get;
  phone is a phone's width, so its labels read at phone size. Both are tall
  enough that what a frame shows is in view without scrolling.
*/
const WIDTHS = {
	desktop: { width: 1280, height: 1400 },
	phone: { width: 430, height: 1100 }
} as const
type Width = keyof typeof WIDTHS
const SCALE = 2

/**
 * The window every desktop frame fills (`DESKTOP_FRAME` in `library-band.tsx`,
 * at `SCALE`): as wide as the dashboard's content, so nothing is cut at a side.
 */
const DESKTOP_FRAME = { width: 1008, height: 630 }
/** The scene page fills the view's height, so at this one it is as tall as the window. */
const SCENE_VIEW_HEIGHT = 690

const THEMES: Exclude<ThemeMode, 'system'>[] = ['light', 'dark']

/*
  The organization the frames show. `.example` addresses cannot receive mail, and
  the names are made up for the shot.
*/
const OWNER = { email: 'mara@nordform.example', name: 'Mara Lindgren' }
const TEAMMATES = [
	{ email: 'jonas@nordform.example', name: 'Jonas Weber', role: 'admin' },
	{ email: 'aiko@nordform.example', name: 'Aiko Tanaka', role: 'member' },
	{ email: 'luca@nordform.example', name: 'Luca Romano', role: 'member' },
	{ email: 'sofia@nordform.example', name: 'Sofia Marin', role: 'member' },
	{ email: 'emil@nordform.example', name: 'Emil Novak', role: 'member' },
	{ email: 'clara@nordform.example', name: 'Clara Dubois', role: 'member' },
	{ email: 'tom@nordform.example', name: 'Tom Becker', role: 'member' }
] as const
const ORGANIZATION = 'Nordform'
const PROJECT = 'Spring collection'
/** Each folder, and the scenes in it: names alone, which the frames only count. */
const FOLDERS = {
	Chairs: ['Dining chair', 'Armchair', 'Bar stool', 'Bench'],
	Lighting: ['Floor lamp', 'Pendant lamp'],
	'Campaign pages': ['Spring teaser', 'Garden set', 'Store window']
}
/** Sample buttons in the Publisher, the name each scene is saved under, and whether it is published. */
const SCENES = [
	{ sample: /^Sheen Chair/, name: 'Lounge chair', live: true },
	{ sample: /^Toy Car/, name: 'Toy car', live: false },
	{ sample: /^Camera/, name: 'Film camera', live: true }
]
/** The scene the third frame opens. */
const FEATURED_SCENE = SCENES[0].name
const FEATURED_DESCRIPTION = 'Velvet seat on wooden legs, in two fabrics.'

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
		for (const [folder, scenes] of Object.entries(FOLDERS)) {
			await sql`
				insert into scene_folders (project_id, name, owner_id)
				select ${projectId}, ${folder}, ${owner.id}
				where not exists (
					select 1 from scene_folders where project_id = ${projectId} and name = ${folder}
				)
			`
			for (const scene of scenes) {
				await sql`
					insert into scenes (project_id, folder_id, name)
					select ${projectId}, id, ${scene} from scene_folders
					where project_id = ${projectId} and name = ${folder} and not exists (
						select 1 from scenes where project_id = ${projectId} and name = ${scene}
					)
				`
			}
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

/** Before the scene is published, so its page has no change waiting. */
async function describeFeaturedScene(id: string) {
	const sql = postgres(assertLocal('DATABASE_URL', process.env.DATABASE_URL), {
		prepare: false,
		max: 1
	})
	try {
		await sql`
			update scenes set description = ${FEATURED_DESCRIPTION} where id = ${id}
		`
	} finally {
		await sql.end()
	}
}

async function isLive(id: string): Promise<boolean> {
	const sql = postgres(assertLocal('DATABASE_URL', process.env.DATABASE_URL), {
		prepare: false,
		max: 1
	})
	try {
		const rows = await sql`select 1 from scene_published where scene_id = ${id}`
		return rows.length > 0
	} finally {
		await sql.end()
	}
}

/** The scenes marked live, published through the Publisher as anyone would. */
async function publishScenes(
	browser: Browser,
	session: Session,
	projectId: string
) {
	const context = await newContext(browser, session, 'light', 'desktop')
	try {
		for (const scene of SCENES.filter(({ live }) => live)) {
			const id = await sceneId(projectId, scene.name)
			if (await isLive(id)) continue
			console.log(`  publishing ${scene.name}`)
			const page = await context.newPage()
			await page.goto(`${BASE_URL}/publisher/${id}`)
			await page
				.getByText('Preparing the scene')
				.waitFor({ state: 'hidden', timeout: 120_000 })
			// The card at the canvas's corner opens the panel with the button.
			await page.getByRole('button', { name: /^Publish\s*Draft/ }).click()
			await page.getByRole('button', { name: 'Publish', exact: true }).click()
			await page
				.getByRole('alertdialog')
				.getByRole('button', { name: 'Publish', exact: true })
				.click()
			const deadline = Date.now() + 120_000
			while (!(await isLive(id))) {
				if (Date.now() > deadline)
					throw new Error(`"${scene.name}" was not published.`)
				await page.waitForTimeout(1000)
			}
			await page.close()
		}
	} finally {
		await context.close()
	}
}

/*
  Chromium refuses a screenshot ("Unable to capture screenshot") while the page
  has no frame to give, such as mid-navigation: the dashboard can revalidate or
  refresh its session just after it loads. Each attempt waits for the page to
  settle and for a painted frame first.
*/
async function screenshot(
	page: Page,
	clip: { x: number; y: number; width: number; height: number }
): Promise<Buffer> {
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
			return await page.screenshot({
				type: 'png',
				animations: 'disabled',
				clip
			})
		} catch (error) {
			if (attempt === 3)
				throw new Error(`Could not capture ${page.url()}`, { cause: error })
			console.log(`  screenshot of ${page.url()} failed, retrying`)
			await page.waitForTimeout(1500)
		}
	}
}

/** Air around what a frame shows, in CSS pixels. */
const MARGIN = 16

/**
 * The frame around `parts`, with air, inside the page. On a wide screen it is
 * the window's shape, from the top of `parts` down and centered across them.
 */
async function cut(
	page: Page,
	width: Width,
	...parts: Locator[]
): Promise<Buffer> {
	const boxes = await Promise.all(parts.map((part) => part.boundingBox()))
	if (boxes.some((box) => !box))
		throw new Error(`Nothing to cut on ${page.url()}`)
	const left = Math.max(0, Math.min(...boxes.map((box) => box!.x)) - MARGIN)
	const top = Math.max(0, Math.min(...boxes.map((box) => box!.y)) - MARGIN)
	const right = Math.max(...boxes.map((box) => box!.x + box!.width)) + MARGIN
	const bottom = Math.max(...boxes.map((box) => box!.y + box!.height)) + MARGIN
	const view = page.viewportSize()!
	if (width === 'desktop')
		return screenshot(page, {
			x: (left + right - DESKTOP_FRAME.width) / 2,
			y: Math.min(top, view.height - DESKTOP_FRAME.height),
			...DESKTOP_FRAME
		})
	return screenshot(page, {
		x: left,
		y: top,
		width: Math.min(right, view.width) - left,
		height: Math.min(bottom, view.height) - top
	})
}

/** The three frames, in the band's order, each cut to what its caption names. */
async function captureFrames(
	page: Page,
	width: Width,
	seeded: Seeded,
	featuredSceneId: string
): Promise<Record<Frame, Buffer>> {
	const project = `${BASE_URL}/dashboard/projects/${seeded.projectId}`

	await page.goto(project)
	const thumbnails = page.locator('main img')
	await thumbnails.nth(SCENES.length - 1).waitFor()
	const projects = await cut(
		page,
		width,
		page.getByRole('heading', { name: PROJECT, level: 1 }),
		// A phone's window ends within the first scene, so its frame does too.
		width === 'desktop' ? thumbnails.last() : thumbnails.first()
	)

	await page.goto(
		`${BASE_URL}/dashboard/organizations/${seeded.organizationId}`
	)
	const members = page.getByRole('heading', { name: 'People', exact: true })
	await members.waitFor()
	await members.scrollIntoViewIfNeeded()
	const team = await cut(
		page,
		width,
		page.locator('section').filter({ has: members }).last()
	)

	if (width === 'desktop')
		await page.setViewportSize({
			width: WIDTHS.desktop.width,
			height: SCENE_VIEW_HEIGHT
		})
	await page.goto(`${project}/${featuredSceneId}`)
	await page
		.getByText('Preparing the scene')
		.waitFor({ state: 'hidden', timeout: 120_000 })
	await page.waitForTimeout(2000)
	const scene = await cut(
		page,
		width,
		page.locator('canvas').first(),
		page.locator('aside').first()
	)

	return { projects, team, scene }
}

const FRAMES = ['projects', 'team', 'scene'] as const
type Frame = (typeof FRAMES)[number]

async function write(
	shots: Record<Frame, Buffer>,
	width: Width,
	theme: string
) {
	for (const frame of FRAMES) {
		const file = path.join(
			OUTPUT_DIR,
			`library-${frame}-${width}-${theme}.webp`
		)
		await sharp(shots[frame]).webp({ quality: 86 }).toFile(file)
		console.log(`  wrote ${path.relative(process.cwd(), file)}`)
	}
}

async function main() {
	assertLocal('CAPTURE_BASE_URL', BASE_URL)
	await mkdir(OUTPUT_DIR, { recursive: true })

	const seeded = await seed()
	// Headless Chromium draws WebGL on the CPU unless told otherwise, and the
	// Publisher is then too slow to click in.
	const browser = await chromium.launch({ args: ['--enable-gpu'] })
	try {
		const session = await signIn(browser, seeded.password)
		await saveScenes(browser, session, seeded.projectId)
		const featuredSceneId = await sceneId(seeded.projectId, FEATURED_SCENE)
		await describeFeaturedScene(featuredSceneId)
		await publishScenes(browser, session, seeded.projectId)
		for (const theme of THEMES) {
			for (const width of Object.keys(WIDTHS) as Width[]) {
				console.log(`${theme}, ${width}:`)
				const context = await newContext(browser, session, theme, width)
				const page = await context.newPage()
				await write(
					await captureFrames(page, width, seeded, featuredSceneId),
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
