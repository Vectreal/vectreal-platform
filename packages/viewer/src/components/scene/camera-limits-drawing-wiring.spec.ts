/**
 * The limits drawing is mounted from the host's focus, sees the cameras the
 * camera layer flies to, and stays out of the picture.
 *
 * A source guard, because the drawing needs a WebGL context this package's
 * runner does not have; `camera-limits-geometry.spec.ts` covers what it draws.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

const read = (path: string) =>
	readFileSync(join(import.meta.dirname, path), 'utf8')

const viewer = read('../../vectreal-viewer.tsx')
const drawing = read('camera-limits-drawing.tsx')

describe('the camera limits drawing', () => {
	it('is drawn only while the host sets a limit, for the aimed cameras', () => {
		expect(viewer).toMatch(
			/\{cameraLimitsFocus && \(\s*<Suspense fallback=\{null\}>\s*<CameraLimitsDrawing\s+focus=\{cameraLimitsFocus\}\s+cameras=\{aimedCameras\}\s+visitorLimits=\{visitorLimits\}/
		)
	})

	it('loads apart from the viewer, so a page that never sets a limit never fetches it', () => {
		expect(viewer).toMatch(
			/const CameraLimitsDrawing = lazy\(\(\) =>\s*import\('\.\/components\/scene\/camera-limits-drawing'\)/
		)
		expect(viewer).not.toMatch(/^import .*camera-limits-drawing'/m)
		// Captures name the layer without importing the drawing's geometry.
		expect(read('screenshot-pose.ts')).toContain("from './camera-limits-layer'")
		expect(read('scene-model.tsx')).toContain("from './camera-limits-layer'")
	})

	it('draws what a visitor gets, not the host’s editing controls', () => {
		expect(viewer).toMatch(
			/const visitorControls = captureControlsOptions \?\? controlsOptions/
		)
	})

	it('uses each camera’s own limits even in a host’s editing view', () => {
		// Not `constraintsFor`, which drops a camera's own limits while the
		// camera is free: the drawing is how the editor sees them.
		expect(drawing).toMatch(
			/resolveCameraConstraints\(entry\.constraints, visitorLimits\)/
		)
	})

	it('sits on its own layer, which the editor’s camera sees', () => {
		expect(drawing).toMatch(/object\.layers\.set\(CAMERA_LIMITS_LAYER\)/)
		expect(drawing).toMatch(/camera\.layers\.enable\(CAMERA_LIMITS_LAYER\)/)
	})

	it('registers what it draws with the clip planes', () => {
		expect(drawing).toMatch(/useClipExtents\(clipExtents, extents\)/)
	})
})

describe('a camera a host shows', () => {
	it('is drawn only for the camera the host names, from the aimed cameras', () => {
		expect(viewer).toMatch(
			/\{shownCameraId && \(\s*<Suspense fallback=\{null\}>\s*<ShownCameraDrawing\s+cameraId=\{shownCameraId\}\s+cameras=\{aimedCameras\}/
		)
	})

	it('loads with the limits drawing, apart from the viewer', () => {
		expect(viewer).toMatch(
			/const ShownCameraDrawing = lazy\(\(\) =>\s*import\('\.\/components\/scene\/camera-limits-drawing'\)/
		)
	})

	it('keeps the shared layer on while either drawing is up', () => {
		expect(drawing).toMatch(
			/if \(users === 0\) camera\.layers\.disable\(CAMERA_LIMITS_LAYER\)/
		)
	})

	it('draws nothing for a camera with no pose of its own', () => {
		const shown = drawing.slice(
			drawing.indexOf('export function ShownCameraDrawing')
		)
		expect(shown).toMatch(/if \(!pose\?\.framing\) return null/)
		expect(drawing).toMatch(/return pose\.framing \? pose : null/)
	})

	it('shares the limits drawing’s layer and clip planes', () => {
		const shown = drawing.slice(
			drawing.indexOf('export function ShownCameraDrawing')
		)
		expect(shown).toMatch(
			/useEditorOverlay\(group, camera, points, clipExtents\)/
		)
	})
})

describe('the shown camera’s handles', () => {
	const shown = drawing.slice(
		drawing.indexOf('export function ShownCameraDrawing')
	)

	it('report a drag for the camera the host names', () => {
		expect(viewer).toMatch(
			/shownCameraId && onShownCameraOrbit\s*\?\s*\(anchor: OrbitAnchor\) => onShownCameraOrbit\(shownCameraId, anchor\)/
		)
		expect(viewer).toMatch(
			/<ShownCameraDrawing[\s\S]*?model=\{model\}[\s\S]*?onOrbit=\{orbitShownCamera\}/
		)
	})

	it('are given only with a host to report to, to a camera with an aim of its own', () => {
		expect(shown).toMatch(
			/if \(!onOrbit \|\| !shown\?\.hasAim \|\| !model\) return null/
		)
		expect(shown).toMatch(
			/hasAim:\s*\(entry\.target \?\? \(entry as \{ lookAt\?: unknown \}\)\.lookAt\) !==\s*undefined/
		)
		expect(shown).toMatch(/<ShownCameraHandles/)
	})

	it('let the author drag inside the model; only the drawn box follows the guard', () => {
		// The visitors' guard box is drawn as the camera sets it...
		expect(drawing).toMatch(
			/guard: keepsOutside\(entry, storedVector\(entry\.position\), bounds\)/
		)
		// ...and nothing holds the handles back with it.
		expect(shown).not.toMatch(/guard/)
	})

	it('stay to drag when the view has moved off the camera it went to', () => {
		expect(viewer).toMatch(/viewMoved=\{viewMoved\}/)
	})

	it('give a look-at handle only with a host to report its drag to', () => {
		expect(viewer).toMatch(
			/shownCameraId && onShownCameraAim\s*\?\s*\(target: \[number, number, number\]\) =>\s*onShownCameraAim\(shownCameraId, target\)/
		)
		expect(viewer).toMatch(/onAim=\{aimShownCamera\}/)
		expect(shown).toMatch(/model=\{model\}[\s\S]*?onAim=\{onAim\}/)
		expect(read('shown-camera-handles.tsx')).toMatch(
			/\{onAim && \(\s*<EditorHandle\s+position=\{target\}[\s\S]*?onDrag=\{dragAim\}/
		)
	})

	it('slide the look-at point over the model with the query loaded on demand', () => {
		const handles = read('shown-camera-handles.tsx')
		expect(handles).toMatch(
			/import\('\.\/occlusion-raycast'\)\.then\(\s*\(\{ nearestHit \}\) => \{\s*findHit\.current = nearestHit/
		)
		expect(handles).toMatch(/findHit: findHit\.current/)
	})

	it('snap the look-at point to the scene’s hotspots', () => {
		expect(viewer).toMatch(/onAim=\{aimShownCamera\}\s*hotspots=\{hotspots\}/)
		expect(shown).toMatch(/snapPoints=\{snapPoints\}/)
		const handles = read('shown-camera-handles.tsx')
		// Not one the model hides from the pointer.
		expect(handles).toMatch(
			/const farthest = aimed\?\.onSurface\s*\?\s*ray\.origin\.distanceTo\(aimed\.point\) \+ modelSize \* SURFACE_TOLERANCE\s*: Infinity/
		)
		expect(handles).toMatch(
			/const snapped = snapToPoint\(\s*ray,\s*snapPoints\.map\(\(snap\) => snap\.position\),\s*camera,\s*viewportHeight,\s*radiusPx,\s*farthest\s*\)/
		)
		expect(handles).toMatch(/const point = snapped \?\? aimed\?\.point/)
		// And names the hotspot it caught.
		expect(handles).toMatch(
			/label=\{caughtHotspot \? `Looks at · \$\{caughtHotspot\}` : 'Looks at'\}/
		)
	})

	it('keep the ring and the orbit sphere inside the clip planes', () => {
		expect(shown).toMatch(/\.\.\.\(handles\?\.ring \?\? \[\]\)/)
		expect(shown).toMatch(/\.\.\.\(handles\?\.sphere \?\? \[\]\)/)
	})
})

describe('the shown camera’s orbit', () => {
	const handles = read('shown-camera-handles.tsx')

	// What the knob does is the shared `OrbitKnobHandles`'s, guarded in
	// `orbit-knob-handles-wiring.spec.ts`; here, how the camera mounts it.
	it('orbits the point the camera looks at, faint through the model', () => {
		expect(handles).toMatch(
			/<OrbitKnobHandles\s+center=\{target\}\s+position=\{position\}\s+occluder=\{model\}/
		)
	})

	it('takes the knob on its disc alone, on a full sphere', () => {
		expect(handles).not.toMatch(/knobMinRadius|bodyRadius/)
		expect(handles).not.toMatch(/range=/)
		// Its own dots, Distance and Looks at, stay over the model.
		expect(handles).not.toMatch(/hideBehindModel/)
	})

	it('stores every drag in the camera’s own distance', () => {
		expect(handles).toMatch(
			/onAnchor=\{\(next\) => onOrbit\(stored\(next\)\)\}/
		)
		expect(handles).toMatch(
			/const stored = \(next: OrbitAnchor\): OrbitAnchor => \(\{\s*\.\.\.next,\s*distance: next\.distance \/ fit\s*\}\)/
		)
	})

	it('draws the line to the look-at point whole while Distance or Looks at is dragged', () => {
		const drawing = read('camera-limits-drawing.tsx')
		expect(drawing).toMatch(
			/const lookWhole = dragged === 'distance' \|\| dragged === 'aim'/
		)
		expect(drawing).toMatch(
			/path=\{\[shown\.pose\.position, shown\.pose\.target\]\}\s+reach=\{reach\}\s+color=\{NEUTRAL\}\s+whole=\{lookWhole\}/
		)
		expect(drawing).toMatch(/onDraggedChange=\{setDragged\}/)
		const handles = read('shown-camera-handles.tsx')
		for (const key of ['knob', 'distance', 'aim']) {
			expect(handles).toContain(`onDraggingChange={reportDrag('${key}')}`)
		}
		expect(handles).toMatch(/onDragged\.current\?\.\(dragged\)/)
		// Gone mid-drag, it tells the drawing nothing is dragged.
		expect(handles).toMatch(/onDragged\.current\?\.\(null\)/)
	})
})

describe('a capture with no pose to resolve', () => {
	it('renders the live camera without the drawing', () => {
		const model = read('scene-model.tsx')
		expect(model).toMatch(
			/activeCamera\.layers\.disable\(CAMERA_LIMITS_LAYER\)\s*try \{\s*gl\.render\(scene, activeCamera\)\s*\} finally \{\s*if \(drawn\) activeCamera\.layers\.enable\(CAMERA_LIMITS_LAYER\)/
		)
	})
})

describe('the camera being edited, in three roles', () => {
	it('draws its look line fading from the camera, its view edges only while Field of view changes, whole', () => {
		const shown = drawing.slice(
			drawing.indexOf('export function ShownCameraDrawing')
		)
		expect(shown).toMatch(
			/<FadingLine\s+path=\{\[shown\.pose\.position, shown\.pose\.target\]\}\s+reach=\{reach\}\s+color=\{NEUTRAL\}/
		)
		// Its field of view is its small drawing's shape; the edges of its
		// view show only while the host changes it, and then whole.
		expect(shown).toMatch(
			/\{fovActive &&\s*drawing\.cone\s*\.slice\(0, 4\)\s*\.map\(\(edge, index\) => \(\s*<FadingLine\s+key=\{`edge-\$\{index\}`\}\s+path=\{edge\}\s+reach=\{1\}[\s\S]*?whole\s*\/>/
		)
		expect(read('../../vectreal-viewer.tsx')).toMatch(
			/fovActive=\{activeCameraProperty === 'fov'\}/
		)
		expect(shown).not.toMatch(/drawing\.(body|cone)\.map/)
		expect(shown).not.toMatch(/dashed/)
		// Calm at rest, longer while a handle is active.
		expect(shown).toMatch(/const reach = lit \? FADE_LIT : FADE_REST/)
		expect(shown).toMatch(/onActiveChange=\{setLit\}/)
		// The cross marks the look-at point only where no dot does.
		expect(shown).toMatch(/\{!\(handles && onAim\) &&\s*drawing\.lookAt\.map/)
	})

	it('gives Distance and Looks at small discs with their icons', () => {
		const handles = read('shown-camera-handles.tsx')
		expect(handles).toMatch(
			/<DistanceGrip\s+knob=\{position\}\s+center=\{target\}\s+distance=\{anchor\.distance\}\s+limits=\{limits\}\s+value=\{distance\}\s+onDistance=\{\(next\) => onOrbit\(stored\(\{ \.\.\.anchor, distance: next \}\)\)\}/
		)
		expect(handles).toMatch(/distanceLimits\(\{ bounds, fit \}\)/)
		expect(handles).toMatch(/icon=\{AimIcon\}\s+secondary/)
		// Each handle lights the camera's guides.
		for (const key of ['knob', 'distance', 'aim']) {
			expect(handles).toContain(`onActiveChange={report('${key}')}`)
		}
		expect(handles).toMatch(/onActive\.current\?\.\(lit\)/)
		expect(handles).toMatch(
			/useEffect\(\s*\(\) => \(\) => \{\s*onActive\.current\?\.\(false\)/
		)
	})
})
