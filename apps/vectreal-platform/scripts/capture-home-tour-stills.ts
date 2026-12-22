/**
 * Captures the stills the home page's chair story shows on a phone
 * (`services-band.tsx`): the scene `HOME_TOUR_SCENE` names, from each of its
 * saved cameras in each of its fabrics, as the tour shows them on a wide
 * screen. A phone scrolls through these instead of loading the scene, which
 * keeps the scroll story whole and the download small; the scene itself
 * loads only when the reader asks to explore it.
 *
 * Run via: pnpm nx run vectreal-platform:capture-tour-stills
 * Run again whenever the scene's cameras or fabrics change.
 *
 * Needs the dev server (`pnpm nx dev vectreal-platform`), which serves the
 * embed SDK to the capture page, and `HOME_TOUR_SCENE` set to the scene's
 * embed URL, which may be on another deployment: the scene is read through its
 * public embed, as any site embeds it.
 */
import { mkdir } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { chromium } from '@playwright/test'
import sharp from 'sharp'

import {
	TOUR_STILL_FABRICS,
	tourStillFile
} from '../app/components/home/tour-stills'

const scriptDir = path.dirname(fileURLToPath(import.meta.url))
const OUTPUT_DIR = path.resolve(scriptDir, '../app/assets/home/tour')
const SDK = path.resolve(scriptDir, '../../../packages/embed/src/index.ts')

const BASE_URL = process.env.CAPTURE_BASE_URL ?? 'http://localhost:4200'

/*
  A 4:3 frame, the phone stage's, at twice a phone's stage width: the middle
  of the scene as the tour shows it on a wide screen, where it stands larger
  than in a frame of the still's own shape.
*/
const STILL = { width: 960, height: 720 }
const VIEW = { width: 1440, height: 900 }
const CUT_WIDTH = (VIEW.height * STILL.width) / STILL.height

/** The scene alone: a picture of the viewer's own controls, which would do nothing, misleads. */
const SCENE_ONLY =
	'body :not(iframe, canvas, :has(canvas)) { visibility: hidden !important }'

/** The viewer renders 32 jittered frames once the camera rests, then stops; this outlasts them. */
const SETTLE_MS = 6000

async function main() {
	const { hostname } = new URL(BASE_URL)
	if (!['localhost', '127.0.0.1', '[::1]'].includes(hostname)) {
		throw new Error(
			`Refusing ${hostname}: the capture page is served by a local dev server only.`
		)
	}
	const scene = process.env.HOME_TOUR_SCENE?.trim()
	if (!scene) throw new Error('Set HOME_TOUR_SCENE to the scene’s embed URL.')
	const embed = new URL(scene)
	for (const [key, value] of [
		['cameraControls', '0'],
		['hotspots', '0'],
		['hint', '0'],
		['autoRotate', '0']
	])
		embed.searchParams.set(key, value)
	await mkdir(OUTPUT_DIR, { recursive: true })

	const browser = await chromium.launch({
		args: ['--use-angle=metal', '--enable-gpu']
	})
	try {
		const { width, height } = VIEW
		const page = await browser.newPage({ viewport: { width, height } })
		// A page of this origin: the embed answers a host with an origin of its own, never a blank page.
		await page.goto(`${BASE_URL}/robots.txt`)
		await page.setContent(
			`<body style="margin:0"><iframe id="scene" style="border:0;width:${width}px;height:${height}px" src="${embed}"></iframe></body>`
		)
		const cameras: string[] = await page.evaluate(async (sdk) => {
			const { VectrealEmbed } = await import(sdk)
			const connection = new VectrealEmbed(document.getElementById('scene'), {
				readyTimeout: 120_000
			})
			Object.assign(window, { connection })
			const info = await connection.ready()
			connection.setTransition({ type: 'none' })
			return info.cameras.map((camera: { id: string }) => camera.id)
		}, `/@fs${SDK}`)

		for (const [station, camera] of cameras.entries()) {
			for (const fabric of TOUR_STILL_FABRICS) {
				await page.evaluate(
					([id, variant]) => {
						const { connection } = window as unknown as {
							connection: {
								activateCamera: (id: string) => void
								setMaterialVariant: (variant: string) => void
							}
						}
						connection.activateCamera(id)
						connection.setMaterialVariant(variant)
					},
					[camera, fabric]
				)
				await page.waitForTimeout(SETTLE_MS)
				const png = await page.screenshot({
					type: 'png',
					style: SCENE_ONLY
				})
				const target = path.join(OUTPUT_DIR, tourStillFile(station, fabric))
				await sharp(png)
					.extract({
						left: (width - CUT_WIDTH) / 2,
						top: 0,
						width: CUT_WIDTH,
						height
					})
					.resize(STILL.width, STILL.height)
					.webp({ quality: 80 })
					.toFile(target)
				console.log(`wrote ${path.relative(process.cwd(), target)}`)
			}
		}
	} finally {
		await browser.close()
	}
}

main().catch((error: unknown) => {
	console.error(error)
	process.exitCode = 1
})
