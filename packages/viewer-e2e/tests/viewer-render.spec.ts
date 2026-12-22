import { expect, type Locator, type Page, test } from '@playwright/test'
import sharp from 'sharp'

// These assertions run against a throwaway Vite app that installed
// @vctrl/viewer from the local Verdaccio registry (i.e. the real published
// tarball, not the workspace source). A green run proves the package can be
// installed, bundled, and rendered on a clean integration site.

test('viewer mounts without a runtime crash', async ({ page }) => {
	const consoleErrors: string[] = []
	page.on('console', (msg) => {
		if (msg.type() === 'error') consoleErrors.push(msg.text())
	})
	const pageErrors: string[] = []
	page.on('pageerror', (err) => pageErrors.push(err.message))

	await page.goto('/')

	// The host element renders synchronously; its presence proves the bundle
	// loaded and the module graph resolved.
	await expect(page.getByTestId('viewer-host')).toBeVisible()

	// The error boundary swaps in this node on a render-time crash.
	await expect(page.getByTestId('viewer-crashed')).toHaveCount(0)

	// Wait for the viewer to report a successful mount via the imperative API.
	await page.waitForFunction(
		() => window.__VIEWER_E2E__?.status === 'mounted',
		undefined,
		{ timeout: 15000 }
	)

	const flag = await page.evaluate(() => window.__VIEWER_E2E__)
	expect(flag?.status, flag?.error).toBe('mounted')

	// @vctrl/hooks probe: proves the published hooks package resolves its
	// externalized @vctrl/core dependency at runtime (and that the root export
	// works), not just that viewer renders.
	await expect(page.getByTestId('hooks-crashed')).toHaveCount(0)
	await page.waitForFunction(
		() => window.__HOOKS_E2E__?.status === 'ok',
		undefined,
		{ timeout: 15000 }
	)
	const hooksFlag = await page.evaluate(() => window.__HOOKS_E2E__)
	expect(hooksFlag?.status, hooksFlag?.error).toBe('ok')

	// `mounted` fires before the scene has framed; markers draw once it has,
	// which on a cold dev load can take longer than an assertion's timeout.
	await page.waitForFunction(
		() => window.__VIEWER_READY__ === true,
		undefined,
		{
			timeout: 30000
		}
	)

	// Hotspots, in a real browser, from the published tarball. The seam test in
	// the platform app asserts which props are handed over; this asserts what the
	// package actually draws when it gets them - and that the two markers a
	// visitor must never see are not among them.
	const markers = page.locator('.vctrl-viewer-hotspot')
	await expect(markers).toHaveCount(2)
	await expect(page.getByRole('img', { name: 'Public marker' })).toBeVisible()
	await expect(page.getByLabel('Internal marker')).toHaveCount(0)
	await expect(page.getByLabel('Hidden marker')).toHaveCount(0)

	// The published stylesheet is scoped to the viewer, so a page element
	// outside it keeps its own meaning for a class the viewer also uses.
	await expect(page.getByTestId('host-utility')).toBeVisible()

	expect(pageErrors, pageErrors.join('\n')).toEqual([])
})

test('a visitor can leave the camera a hotspot flew them to', async ({
	page
}) => {
	// Framing, then three flights, each a few seconds under software GL. It
	// took 21s of the default 30s on a built consumer in CI.
	test.setTimeout(60000)

	await page.goto('/')
	await page.waitForFunction(
		() => window.__VIEWER_E2E__?.status === 'mounted',
		undefined,
		{ timeout: 15000 }
	)

	const marker = page.getByRole('button', { name: 'Camera marker' })
	const back = page.getByRole('button', { name: 'Back to scene view' })

	// No way back is offered where there is nothing to come back from.
	await expect(back).toHaveCount(0)

	// `mounted` fires before the scene has framed, so this click usually lands
	// early, as a visitor's can: the viewer holds it and flies once framing is
	// done. The first wait therefore spans framing, which in a dev build under
	// software GL can outlast the default five seconds.
	await marker.click()
	await expect(back).toBeVisible({ timeout: 20000 })
	await expect(page.getByRole('status')).toHaveText('Viewing Camera marker')

	// An open card claims the first Escape; the view stays where it is.
	await expect(marker).toHaveAttribute('aria-expanded', 'true')
	await page.keyboard.press('Escape')
	await expect(marker).toHaveAttribute('aria-expanded', 'false')
	await expect(back).toBeVisible()

	// The second leaves the hotspot's camera.
	await page.keyboard.press('Escape')
	await expect(back).toHaveCount(0)
	await expect(page.getByRole('status')).toHaveText('Back to scene view')

	// And the control does the same, taking the hotspot's card with it: the
	// card describes a place the visitor is no longer standing at.
	await marker.click()
	await expect(marker).toHaveAttribute('aria-expanded', 'true')
	await back.click()
	await expect(back).toHaveCount(0)
	await expect(marker).toHaveAttribute('aria-expanded', 'false')
})

test('a keyboard or screen reader user can find and turn the viewer', async ({
	page
}) => {
	test.setTimeout(60000)

	await page.goto('/')
	await page.waitForFunction(
		() => window.__VIEWER_READY__ === true,
		undefined,
		{
			timeout: 30000
		}
	)

	const viewer = page.getByRole('application', { name: 'A blue box' })
	await expect(viewer).toHaveAttribute('aria-roledescription', '3D viewer')
	await expect(viewer).toHaveAccessibleDescription(
		'Arrow keys rotate the view. Shift and arrow keys pan. Plus and minus zoom. Home resets the view.'
	)

	// The viewer comes before the markers drawn inside it.
	await page.keyboard.press('Tab')
	await expect(viewer).toBeFocused()

	// Read from the camera, not from screenshots: a screenshot costs whatever
	// the chrome over the canvas costs to composite, and under software GL on a
	// CI runner one took longer than the poll.
	const cameraPosition = () =>
		page.evaluate(async () => (await window.__CAMERA__?.())?.position ?? null)
	const still = await cameraPosition()
	expect(still).not.toBeNull()
	await page.keyboard.press('ArrowLeft')
	await expect.poll(cameraPosition).not.toEqual(still)
	await expect(viewer).toBeFocused()

	// Home flies back to the camera in use, which the host hears about.
	const eventsSoFar = await page.evaluate(
		() => window.__VIEWER_EVENTS__?.length ?? 0
	)
	await page.keyboard.press('Home')
	await expect
		.poll(() =>
			page.evaluate(
				(from) => window.__VIEWER_EVENTS__?.slice(from) ?? [],
				eventsSoFar
			)
		)
		.toContain('camera_changed')
})

test('a visitor who cannot drag or pinch zooms and turns with the view buttons', async ({
	page
}) => {
	test.setTimeout(60000)

	await page.goto('/')
	await page.waitForFunction(
		() => window.__VIEWER_READY__ === true,
		undefined,
		{ timeout: 30000 }
	)

	const viewer = page.getByRole('application', { name: 'A blue box' })
	const buttons = viewer.getByRole('group', { name: 'Zoom and turn' })
	const cameraPosition = () =>
		page.evaluate(async () => (await window.__CAMERA__?.())?.position ?? null)

	// Loaded from the package's own chunk, only because the prop asks for it.
	const still = await cameraPosition()
	expect(still).not.toBeNull()
	await buttons.getByRole('button', { name: 'Turn left' }).click()
	await expect.poll(cameraPosition).not.toEqual(still)

	const turned = await cameraPosition()
	await buttons.getByRole('button', { name: 'Zoom in' }).click()
	await expect.poll(cameraPosition).not.toEqual(turned)
	await expect(buttons.getByRole('button', { name: 'Zoom in' })).toBeFocused()
})

test('the full screen button shows the viewer full screen and back', async ({
	page
}) => {
	await page.goto('/')
	await page.waitForFunction(
		() => window.__VIEWER_READY__ === true,
		undefined,
		{
			timeout: 30000
		}
	)

	const viewer = page.getByRole('application', { name: 'A blue box' })
	await viewer.getByRole('button', { name: 'Full screen' }).click()
	await expect
		.poll(() =>
			page.evaluate(() =>
				document.fullscreenElement?.getAttribute('aria-roledescription')
			)
		)
		.toBe('3D viewer')

	await viewer.getByRole('button', { name: 'Exit full screen' }).click()
	await expect
		.poll(() => page.evaluate(() => document.fullscreenElement))
		.toBeNull()
})

/*
  Where the camera switcher sits, asked once it has arrived. It mounts only
  when the loader has let go, which is after `viewer_ready`, and it opens from
  a dot (`vctrl-camera-controls-in` scales and clips it), which an
  IntersectionObserver counts. Under software GL a CI runner paints a frame
  every few seconds, so a check made on mount read the dot, or no switcher yet.
  A cancelled animation (an arrow's hover transition cut short) has ended too,
  so its rejection counts as arrived; a switcher that went away fails the
  check that follows.
*/
async function arrived(switcher: Locator) {
	await switcher.waitFor()
	await switcher.evaluate((element) =>
		Promise.all(
			element
				.getAnimations({ subtree: true })
				.map((animation) => animation.finished.catch(() => undefined))
		)
	)
	return switcher
}

/*
  The viewer fills the box its host gives it and never sizes that box from
  its own canvas. Full screen draws the canvas at the screen's size; when
  that size counted as the viewer's content, a stage that grows to fit its
  content kept it after exit, and every control sat below the visible
  stage.
*/
test('leaving full screen gives the stage back its size and its controls', async ({
	page
}) => {
	test.setTimeout(60000)

	await page.goto('/?sizing-case=stage')
	await page.waitForFunction(
		() => window.__VIEWER_READY__ === true,
		undefined,
		{ timeout: 30000 }
	)

	const box = page.getByTestId('viewer-box')
	const viewer = page.getByRole('application', { name: 'A sized box' })
	const switcher = viewer.locator('.vctrl-viewer-camera-controls')
	const before = await box.boundingBox()
	await expect(await arrived(switcher)).toBeInViewport({ ratio: 1 })

	await viewer.getByRole('button', { name: 'Full screen' }).click()
	await expect
		.poll(() => page.evaluate(() => document.fullscreenElement !== null))
		.toBe(true)
	await viewer.getByRole('button', { name: 'Exit full screen' }).click()
	await expect
		.poll(() => page.evaluate(() => document.fullscreenElement))
		.toBeNull()

	await expect
		.poll(async () => (await box.boundingBox())?.height)
		.toBe(before?.height)
	await expect(await arrived(switcher)).toBeInViewport({ ratio: 1 })

	// A control the host turns off and on again comes back where it was.
	const toggle = page.getByRole('button', { name: 'Toggle camera switcher' })
	await toggle.click()
	await expect(switcher).toHaveCount(0)
	await toggle.click()
	await expect(await arrived(switcher)).toBeInViewport({ ratio: 1 })
})

/*
  The viewer anchors its own controls. Left static, its root handed them to
  whatever box the host had positioned: in a page that positions none, the
  whole page, so they sat at the bottom of the window, below the viewer.
*/
test('the controls sit inside the viewer in a host that positions nothing', async ({
	page
}) => {
	test.setTimeout(60000)

	await page.goto('/?sizing-case=flow')
	await page.waitForFunction(
		() => window.__VIEWER_READY__ === true,
		undefined,
		{ timeout: 30000 }
	)

	const viewer = page.getByRole('application', { name: 'A sized box' })
	const switcher = await arrived(
		viewer.locator('.vctrl-viewer-camera-controls')
	)
	const fullscreen = viewer.getByRole('button', { name: 'Full screen' })
	const stage = await viewer.boundingBox()
	expect(stage).not.toBeNull()
	for (const control of [switcher, fullscreen]) {
		const box = await control.boundingBox()
		expect(box).not.toBeNull()
		if (!stage || !box) return
		expect(box.y).toBeGreaterThanOrEqual(stage.y)
		expect(box.y + box.height).toBeLessThanOrEqual(stage.y + stage.height)
		expect(box.x).toBeGreaterThanOrEqual(stage.x)
		expect(box.x + box.width).toBeLessThanOrEqual(stage.x + stage.width)
	}
})

test('a host that gives no height still gets the default 300 by 150', async ({
	page
}) => {
	await page.goto('/?sizing-case=unsized')
	await page.waitForFunction(
		() => window.__VIEWER_READY__ === true,
		undefined,
		{ timeout: 30000 }
	)

	const box = page.getByTestId('viewer-box')
	await expect.poll(async () => (await box.boundingBox())?.height).toBe(150)

	// A wider window must not grow it either.
	await page.setViewportSize({ width: 1600, height: 1000 })
	await expect.poll(async () => (await box.boundingBox())?.height).toBe(150)
})

test('a double-click focuses the model, and on the background frames it again', async ({
	page
}) => {
	test.setTimeout(60000)
	await page.goto('/?src-case')
	await page.waitForFunction(() => window.__SRC_READY__ === true, undefined, {
		timeout: 30000
	})

	// A loaded model, no hotspots and nothing else animating, so the canvas
	// changes only when the camera moves.
	const canvas = page.getByTestId('src-viewer').locator('canvas')
	// At rest the viewer accumulates samples for a few frames; compare frames
	// it has finished drawing.
	const settled = async () => {
		let previous = await canvas.screenshot()
		for (;;) {
			await page.waitForTimeout(250)
			const next = await canvas.screenshot()
			if (next.equals(previous)) return next
			previous = next
		}
	}
	const opening = await settled()
	await canvas.dblclick()
	await expect
		.poll(async () => (await canvas.screenshot()).equals(opening))
		.toBe(false)

	await canvas.dblclick({ position: { x: 8, y: 8 } })
	await expect
		.poll(async () => (await settled()).equals(opening), { timeout: 15000 })
		.toBe(true)
})

test('the first-time hint says how to move, and goes on the first move', async ({
	page
}) => {
	test.setTimeout(60000)

	await page.goto('/?hint-case')
	await page.waitForFunction(
		() => window.__VIEWER_READY__ === true,
		undefined,
		{
			timeout: 30000
		}
	)

	// Panning is off in this scene, so the line leaves it out.
	// `viewer_ready` fires once the first view is framed, but the hint waits
	// for the loader to finish fading out. Under software GL on a loaded
	// runner the page can draw no frame at all for several seconds right
	// after framing, which holds that fade, so the default five seconds is
	// not enough to see it start. The hint stays until the first move, so
	// waiting longer cannot let it go unseen.
	const hint = page.getByText('Drag to rotate, scroll to zoom', { exact: true })
	await expect(hint).toBeVisible({ timeout: 20000 })

	await page.mouse.move(640, 360)
	await page.mouse.down()
	await page.mouse.up()
	await expect(hint).toHaveCount(0)
})

/** The color at the middle of the viewer, which fills the top 60% of the page. */
async function viewerCenter(page: Page) {
	const shot = await page.screenshot({
		clip: { x: 638, y: 214, width: 4, height: 4 },
		timeout: 5000
	})
	const { data } = await sharp(shot).raw().toBuffer({ resolveWithObject: true })
	return [data[0], data[1], data[2]]
}

const isPageWhite = ([r, g, b]: number[]) => r > 240 && g > 240 && b > 240

for (const [query, unloads] of [
	['offscreen-case', true],
	['offscreen-case=pause', false]
] as const) {
	test(`scrolled back into view, a viewer that ${unloads ? 'unloads' : 'pauses'} off-screen shows its scene at once`, async ({
		page
	}) => {
		test.setTimeout(60000)
		await page.goto(`/?${query}`)
		await page.waitForFunction(
			() => window.__VIEWER_READY__ === true,
			undefined,
			{
				timeout: 30000
			}
		)
		await expect
			.poll(() => viewerCenter(page).then(isPageWhite), { timeout: 20000 })
			.toBe(false)

		await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
		// Out by more than the viewer's own margin, so an unloading canvas goes.
		await expect
			.poll(() => page.locator('canvas[data-engine]').count(), {
				timeout: 10000
			})
			.toBe(unloads ? 0 : 1)
		// Unloaded, it holds a copy of its last frame, which is what shows on
		// return until the new canvas draws.
		expect(await page.locator('canvas:not([data-engine])').count()).toBe(
			unloads ? 1 : 0
		)

		await page.evaluate(() => window.scrollTo(0, 0))
		expect(isPageWhite(await viewerCenter(page))).toBe(false)
	})
}

async function openTapCase(page: Page, query: string) {
	await page.goto(`/?${query}`)
	await page.waitForFunction(
		() => window.__VIEWER_READY__ === true,
		undefined,
		{
			timeout: 30000
		}
	)
}

const azimuth = (page: Page) =>
	page.evaluate(() => window.__VIEW_AZIMUTH__ ?? 0)

/** A drag across the middle of the viewer, which fills the top 60% of the page. */
async function dragAcross(page: Page) {
	await page.mouse.move(500, 200)
	await page.mouse.down()
	await page.mouse.move(800, 200, { steps: 8 })
	await page.mouse.up()
}

test('a scene that waits for a tap lets the page scroll, starts on the button, and gives scrolling back', async ({
	page
}) => {
	test.setTimeout(60000)
	await openTapCase(page, 'tap-case')

	// The button comes with the rest of the chrome, after the loader's fade.
	const start = page.getByRole('button', { name: 'Click to rotate' })
	await expect(start).toBeVisible({ timeout: 20000 })

	const before = await azimuth(page)
	await dragAcross(page)
	expect(await azimuth(page)).toBeCloseTo(before)

	await page.mouse.move(640, 200)
	await page.mouse.wheel(0, 300)
	await expect
		.poll(() => page.evaluate(() => window.scrollY))
		.toBeGreaterThan(0)
	await page.evaluate(() => window.scrollTo(0, 0))

	await start.click()
	await expect(start).toHaveCount(0)
	await dragAcross(page)
	await expect.poll(() => azimuth(page)).not.toBeCloseTo(before, 0)
	await page.mouse.move(640, 200)
	await page.mouse.wheel(0, 300)
	await page.waitForTimeout(300)
	expect(await page.evaluate(() => window.scrollY)).toBe(0)

	await page
		.getByRole('button', { name: 'Done rotating, back to scrolling' })
		.click()
	await expect(start).toBeVisible()
	const parked = await azimuth(page)
	await dragAcross(page)
	expect(await azimuth(page)).toBeCloseTo(parked)
})

test('a scene that starts immediately takes a drag at once, with no button', async ({
	page
}) => {
	test.setTimeout(60000)
	await openTapCase(page, 'tap-case=immediate')
	// Ready means framed; the loader still fades before input reaches the canvas.
	await page.waitForTimeout(1500)

	const before = await azimuth(page)
	await dragAcross(page)
	await expect.poll(() => azimuth(page)).not.toBeCloseTo(before, 0)
	await expect(
		page.getByRole('button', { name: 'Click to rotate' })
	).toHaveCount(0)
})

test('a scene that waits for a tap keeps auto-rotating before it', async ({
	page
}) => {
	test.setTimeout(60000)
	await openTapCase(page, 'tap-case&spin')
	await expect(
		page.getByRole('button', { name: 'Click to rotate' })
	).toBeVisible({ timeout: 20000 })

	const before = await azimuth(page)
	await expect
		.poll(() => azimuth(page), { timeout: 10000 })
		.not.toBeCloseTo(before, 0)
})

test('a camera switch flies in a host that follows camera_changed', async ({
	page
}) => {
	test.setTimeout(60000)

	await page.goto('/?camera-echo')
	await page.waitForFunction(
		() => window.__VIEWER_READY__ === true && !!window.__CAMERA_ECHO__,
		undefined,
		{ timeout: 30000 }
	)

	// Where the camera stood before the switch: the bounds fit may have moved
	// the opening camera off its stored pose.
	const start = await page.evaluate(
		async () => (await window.__CAMERA_ECHO__?.())?.position ?? null
	)
	expect(start).not.toBeNull()

	await page.getByRole('button', { name: 'Next camera' }).click()

	// Where it stands every frame until it lands. The 2000 ms move can take
	// several seconds of frames under software GL on a loaded runner.
	const side = [6, 0.5, 0]
	const samples = await page.evaluate(async (side) => {
		const positions: number[][] = []
		const until = performance.now() + 15000
		while (performance.now() < until) {
			const snapshot = await window.__CAMERA_ECHO__?.()
			if (snapshot) {
				positions.push(snapshot.position)
				const [x, y, z] = snapshot.position
				if (Math.hypot(x - side[0], y - side[1], z - side[2]) < 0.05) break
			}
			await new Promise((resolve) => requestAnimationFrame(resolve))
		}
		return positions
	}, side)

	const distance = (a: number[], b: number[]) =>
		Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
	const from = start as number[]
	expect(distance(from, side)).toBeGreaterThan(2)
	// A switch that lands at once has no pose between the two ends.
	const between = samples.filter(
		(position) => distance(position, from) > 1 && distance(position, side) > 1
	)
	expect(between.length, JSON.stringify(samples)).toBeGreaterThan(0)
	expect(distance(samples[samples.length - 1], side)).toBeLessThan(0.05)
})

test('a scene whose environment map cannot be downloaded still renders', async ({
	page
}) => {
	// The default map lives on a third-party bucket that a visitor's network, an
	// ad blocker or an outage can take away. The scene is lit from a local room
	// instead of falling to the host page's error boundary.
	test.setTimeout(60000)
	const pageErrors: string[] = []
	page.on('pageerror', (err) => pageErrors.push(err.message))
	let blockedMaps = 0
	await page.route('**/*.hdr', (route) => {
		blockedMaps += 1
		return route.abort()
	})

	await page.goto('/')
	await page.waitForFunction(
		() => window.__VIEWER_READY__ === true,
		undefined,
		{ timeout: 30000 }
	)

	await expect(page.getByTestId('viewer-crashed')).toHaveCount(0)
	await expect(page.locator('.vctrl-viewer-hotspot')).toHaveCount(2)

	// Asked for once: the failure is not retried while the room is on screen.
	await page.waitForTimeout(1000)
	expect(blockedMaps).toBe(1)

	// Contained, not hidden: R3F reports what a boundary in its tree catches
	// through `reportError`, so the host's error monitoring still hears of the
	// missing map, and of nothing else.
	expect(pageErrors.length).toBeGreaterThan(0)
	for (const message of pageErrors) {
		expect(message).toMatch(/^Could not load \S+\.hdr/)
	}
})

test('a model loads from a URL through src, and a bad one shows the fallback', async ({
	page
}) => {
	const pageErrors: string[] = []
	page.on('pageerror', (err) => pageErrors.push(err.message))

	await page.goto('/?src-case')

	// The lazy parser chunk resolved from the installed @vctrl/core, fetched the
	// file and parsed it: the published package's whole src path.
	await page.waitForFunction(
		() => window.__SRC_E2E__ !== undefined,
		undefined,
		{
			timeout: 30000
		}
	)
	const loaded = await page.evaluate(() => window.__SRC_E2E__)
	expect(loaded?.status, loaded?.error).toBe('loaded')
	expect(loaded?.meshes).toBe(1)

	// And the viewer framed and drew it.
	await page.waitForFunction(() => window.__SRC_READY__ === true, undefined, {
		timeout: 30000
	})

	// An address that is not a model ends in the fallback, not a crash, and
	// children of its own do not end the loader early.
	await page.waitForFunction(
		() => window.__SRC_MISSING__?.length === 2,
		undefined,
		{
			timeout: 30000
		}
	)
	await expect(page.getByTestId('src-missing').getByRole('alert')).toHaveText(
		'This model could not be loaded.'
	)
	// `errorFallback={null}` shows nothing.
	await expect(page.getByTestId('src-silent').getByRole('alert')).toHaveCount(0)

	expect(pageErrors, pageErrors.join('\n')).toEqual([])
})

test('publishing bakes occlusion on the GPU into the GLB, from the published core', async ({
	page
}) => {
	const pageErrors: string[] = []
	page.on('pageerror', (err) => pageErrors.push(err.message))
	// A shader that fails to compile is logged, not thrown.
	const consoleErrors: string[] = []
	page.on('console', (msg) => {
		if (msg.type() === 'error') consoleErrors.push(msg.text())
	})

	await page.goto('/?occlusion-bake')
	await page.waitForFunction(
		() => window.__BAKE_E2E__ !== undefined,
		undefined,
		{
			timeout: 30000
		}
	)
	const bake = await page.evaluate(() => window.__BAKE_E2E__)
	if (bake?.status !== 'baked') throw new Error(bake?.error ?? 'no bake')

	// The floor, leaf and shy patch are baked; the box, canopy, decal and
	// ghost have no UVs, so they only cast, or for the ghost, do not.
	expect(bake.baked).toEqual(['floor', 'shy', 'leaf'])
	expect(bake.skipped).toEqual([
		'box:no-uv0',
		'canopy:no-uv0',
		'decal:no-uv0',
		'ghost:no-uv0'
	])

	// Dark under the box, partly open beside it, open far from it. The open
	// texel at the box's mirror image across v = 0.5 proves the bake is read
	// back the right way up: row 0 is v = 0.
	expect(bake.under).toBeLessThan(40)
	expect(bake.beside).toBeGreaterThan(bake.under)
	expect(bake.beside).toBeLessThan(235)
	expect(bake.far).toBeGreaterThan(245)
	expect(bake.mirrored).toBeGreaterThan(245)
	// About half the rays rise steeply enough to meet the canopy. A bake that
	// kept only some of its samples, or aimed them all one way, misses this.
	expect(bake.canopy).toBeGreaterThan(70)
	expect(bake.canopy).toBeLessThan(170)
	// A second shell 2.5 mm over the floor hides nothing from the sky, to
	// grazing rays as to steep ones: the floor under it is as open as the
	// floor far from everything.
	expect(bake.decal).toBeGreaterThan(245)
	// The Materials tool's shadow choices, as the live shadow honors them: a
	// box that casts no shadow leaves the floor under it open, and a patch
	// that receives none bakes open under the canopy.
	expect(bake.ghost).toBeGreaterThan(245)
	expect(bake.shy).toBeGreaterThan(245)

	// Every texel above was read from the published GLB: a PNG in the floor's
	// occlusion slot, on the first UV set.
	expect(bake.storedPng).toBe(true)
	// The light map, baked after the occlusion on the same renderer, from one
	// small light overhead: full light in the open, none under the box or the
	// canopy, and the right way up. Stored as the square root of its share of
	// the scale, so full light reads 255.
	expect(bake.lights.baked).toEqual(['floor', 'shy', 'leaf'])
	expect(bake.lights.scale).toBeCloseTo(1)
	expect(bake.lights.far).toBeGreaterThan(245)
	expect(bake.lights.mirrored).toBeGreaterThan(245)
	expect(bake.lights.under).toBeLessThan(10)
	expect(bake.lights.canopy).toBeLessThan(10)
	expect(bake.lights.decal).toBeGreaterThan(245)
	expect(bake.lights.ghost).toBeGreaterThan(245)
	expect(bake.lights.shy).toBeGreaterThan(245)
	// The leaf shades the floor only under its opaque quadrant, the one at
	// low v: read upside down, the shadow lands on leafClearV instead. The
	// occlusion bake casts through the same ray test, but one quadrant of a
	// small card moves its wide-angle occlusion too little to assert here.
	expect(bake.lights.leafSolid).toBeLessThan(10)
	expect(bake.lights.leafClearU).toBeGreaterThan(245)
	expect(bake.lights.leafClearV).toBeGreaterThan(245)
	// Open floor and the scrap under the box share these texels: half lit,
	// which stores as the square root of a half, about 180. A sum would clip
	// to full light.
	expect(bake.lights.shared).toBeGreaterThan(140)
	expect(bake.lights.shared).toBeLessThan(215)
	// Three's loader reads it back as a switched-off light map carrying the
	// lights it was baked from.
	expect(bake.lights.loaded).toBe(true)
	// The bake is drawn in fenced slices: unsliced, two materials with four
	// occlusion and two light passes each took twelve draws, and the first ray
	// alone is split into tiles. No slice is drawn before the last one's fence
	// has signaled.
	expect(bake.slices.fences).toBeGreaterThan(12)
	expect(bake.slices.early).toBe(0)

	// A GPU reset mid-bake fails the bake rather than ship what it read back.
	expect(bake.contextLoss).toMatch(/GPU reset/)
	expect(pageErrors, pageErrors.join('\n')).toEqual([])
	expect(consoleErrors, consoleErrors.join('\n')).toEqual([])
})

test('a lost WebGL context is redrawn when it comes back, and says so when it does not', async ({
	page
}) => {
	// What a phone does when a page runs short of graphics memory. The canvas
	// used to stay blank for good, with nothing on screen saying why.
	test.setTimeout(60000)
	const pageErrors: string[] = []
	page.on('pageerror', (err) => pageErrors.push(err.message))
	const assetRequests: string[] = []
	page.on('request', (request) => {
		if (/\.(hdr|glb|exr|ktx2|png|jpe?g|webp)(\?|$)/.test(request.url())) {
			assetRequests.push(request.url())
		}
	})

	await page.goto('/')
	await page.waitForFunction(
		() => window.__VIEWER_READY__ === true,
		undefined,
		{ timeout: 30000 }
	)
	const host = page.getByTestId('viewer-host')
	const failure = host.getByRole('alert')
	const loseContext = () =>
		page.evaluate(() => {
			const canvas = document.querySelector(
				'[data-testid="viewer-host"] canvas'
			) as HTMLCanvasElement
			canvas.dataset.lostOnce = 'true'
			const gl = canvas.getContext('webgl2') ?? canvas.getContext('webgl')
			const extension = gl?.getExtension('WEBGL_lose_context')
			if (!extension) throw new Error('WEBGL_lose_context is not available')
			window.__LOSE_CONTEXT__ = extension
			extension.loseContext()
		})
	const eventsSoFar = () => page.evaluate(() => window.__VIEWER_EVENTS__ ?? [])

	// Lost and handed back: a fresh canvas draws the scene the viewer already
	// holds, without asking the network for any of it again.
	const requestsBeforeLoss = assetRequests.length
	await loseContext()
	await page.evaluate(() => window.__LOSE_CONTEXT__?.restoreContext())
	await expect(host.locator('canvas:not([data-lost-once])')).toHaveCount(1)
	expect(await eventsSoFar()).toEqual(
		expect.arrayContaining(['context_lost', 'context_restored'])
	)
	await expect(failure).toHaveCount(0)
	await page.waitForTimeout(1500)
	expect(assetRequests.slice(requestsBeforeLoss)).toEqual([])

	// Lost again right after: the viewer stops and says so rather than leave
	// an empty frame.
	await loseContext()
	await expect(failure).toHaveText(
		"This scene couldn't be shown on this device.Try again"
	)
	await expect(host.locator('canvas')).toHaveCount(0)
	expect(await eventsSoFar()).toContain('render_failed')

	// And a visitor can ask for another go.
	await failure.getByRole('button', { name: 'Try again' }).click()
	await expect(failure).toHaveCount(0)
	await expect(host.locator('canvas')).toHaveCount(1)

	expect(pageErrors, pageErrors.join('\n')).toEqual([])
})

declare global {
	interface Window {
		__VIEWER_EVENTS__?: string[]
		__LOSE_CONTEXT__?: WEBGL_lose_context
		__VIEWER_E2E__?: { status: 'mounted' | 'crashed'; error?: string }
		__HOOKS_E2E__?: { status: 'ok' | 'crashed'; error?: string }
		__VIEWER_READY__?: boolean
		__VIEW_AZIMUTH__?: number
		__SRC_E2E__?: {
			status: 'loaded' | 'error'
			meshes?: number
			error?: string
		}
		__SRC_READY__?: boolean
		__SRC_MISSING__?: string[]
		__BAKE_E2E__?:
			| {
					status: 'baked'
					baked: string[]
					skipped: string[]
					under: number
					beside: number
					far: number
					mirrored: number
					canopy: number
					decal: number
					ghost: number
					shy: number
					storedPng: boolean
					lights: {
						baked: string[]
						scale: number
						under: number
						far: number
						mirrored: number
						canopy: number
						decal: number
						ghost: number
						shy: number
						shared: number
						loaded: boolean
					}
					slices: { fences: number; early: number }
					contextLoss: string
			  }
			| { status: 'error'; error: string }
	}
}
