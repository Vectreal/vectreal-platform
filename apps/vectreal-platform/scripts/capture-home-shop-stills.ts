/**
 * Captures the stills the home page's sample shop page shows
 * (`product-page-sketch.tsx`): the Sheen Chair sample in each of its two
 * fabrics, rendered by the real viewer from the example scene the home page
 * shows live, so the drawing and the scene are the same chair on the same
 * ground.
 *
 * Run via: pnpm nx run vectreal-platform:capture-shop-stills
 *
 * Needs the dev server (`pnpm nx dev vectreal-platform`) and nothing else: the
 * example scene is static, so no database or account is involved. It refuses
 * any address other than localhost.
 */
import { mkdir } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { chromium } from '@playwright/test'
import sharp from 'sharp'

import { CONSENT_POLICY_VERSION } from '../app/constants/consent-policy'
import {
	CONSENT_COOKIE_NAME,
	encodeConsentCookieValue
} from '../app/lib/consent/consent-cookie'

const scriptDir = path.dirname(fileURLToPath(import.meta.url))
const OUTPUT_DIR = path.resolve(scriptDir, '../app/assets/home/shop')

const BASE_URL = process.env.CAPTURE_BASE_URL ?? 'http://localhost:4200'

/** Each fabric, as the scene's variant picker names it, and the file it is saved to. */
const FABRICS = [
	{ variant: 'Mango Velvet', file: 'chair-mango-velvet.webp' },
	{ variant: 'Peacock Velvet', file: 'chair-peacock-velvet.webp' }
] as const

/** The stills' width: twice the largest gallery the drawing gives them. */
const WIDTH = 1280

/** The viewer renders 32 jittered frames once the camera rests, then stops; this outlasts them. */
const SETTLE_MS = 3000

async function main() {
	const { hostname } = new URL(BASE_URL)
	if (!['localhost', '127.0.0.1', '[::1]'].includes(hostname)) {
		throw new Error(
			`Refusing ${hostname}: the shop stills are captured from a local dev server only.`
		)
	}
	await mkdir(OUTPUT_DIR, { recursive: true })

	const browser = await chromium.launch({
		args: ['--use-angle=metal', '--enable-gpu']
	})
	try {
		const context = await browser.newContext({
			viewport: { width: 1440, height: 900 },
			deviceScaleFactor: 2
		})
		// Consent decided (necessary only), so no banner sits over the scene.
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
			}
		])
		const page = await context.newPage()
		// Not 'networkidle': the dev server's HMR socket never lets the network go quiet.
		await page.goto(BASE_URL, { waitUntil: 'load' })

		// The prerendered button is replaced when the page hydrates; a press before that is lost.
		await page.waitForFunction(() =>
			Object.keys(document.querySelector('main') ?? {}).some((key) =>
				key.startsWith('__react')
			)
		)
		// The services band's scroll story, where the chair stands in until a scene is configured.
		const band = page.getByRole('group', { name: 'A sample scroll section' })
		const frame = band.locator('figure > div').first()
		await frame.scrollIntoViewIfNeeded()
		// A wide screen loads the scene on sight; a press does it where it does not.
		const press = band.getByRole('button', { name: /load 3d scene/i })
		// Dispatched: the band's arrival fade can still hold it hidden to a pointer.
		if ((await press.count()) > 0) await press.dispatchEvent('click')
		await band.locator('canvas').waitFor({ timeout: 60_000 })

		/*
		  The viewer's own controls (its fabric picker, the info button) are
		  hidden for each shot: a still shows the chair, and a picture of a
		  control that does nothing would mislead. Shown again to press the next
		  fabric.
		*/
		const chrome = (visibility: string) =>
			band.locator('.vctrl-viewer-chrome').evaluateAll((layers, value) => {
				for (const layer of layers)
					(layer as HTMLElement).style.visibility = value
			}, visibility)

		for (const { variant, file } of FABRICS) {
			// The scene's own fabric picker, which the chair shows since the story's caption has none.
			await band
				.getByRole('radio', { name: variant, includeHidden: true })
				.dispatchEvent('click')
			await page.waitForTimeout(SETTLE_MS)
			await chrome('hidden')
			const png = await frame.screenshot({ type: 'png' })
			await chrome('')
			const target = path.join(OUTPUT_DIR, file)
			await sharp(png)
				.resize({ width: WIDTH })
				.webp({ quality: 82 })
				.toFile(target)
			console.log(`wrote ${path.relative(process.cwd(), target)}`)
		}
	} finally {
		await browser.close()
	}
}

main().catch((error: unknown) => {
	console.error(error)
	process.exitCode = 1
})
