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
		expect(shown).toMatch(/if \(!pose\.framing\) return null/)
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

	it('keep the guard off for a camera saved inside the model', () => {
		expect(shown).toMatch(
			/guard: !isStoredInside\(shown\.storedPosition, bounds\)/
		)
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

	it('reveals its sphere on hover over the knob, circle or arc, and at rest on touch', () => {
		expect(handles).toMatch(
			/const shown: OrbitSphereShown = dragging\s*\?\s*'dragging'\s*:\s*hovered \|\| coarse\s*\?\s*'revealed'\s*:\s*'off'/
		)
		expect(handles).toMatch(
			/<OrbitSphereGuide\s+center=\{target\}\s+radius=\{anchor\.distance\}\s+shown=\{shown\}/
		)
		for (const part of ['circle', 'arc', 'knob']) {
			expect(handles).toContain(`onHoverChange={hoverOf('${part}')}`)
		}
	})

	it('leaves a ghost and trail from where a drag started', () => {
		expect(handles).toMatch(/setDragStart\(position\.clone\(\)\)/)
		// Mounted throughout, so it can fade once the drag lets go.
		expect(handles).toMatch(
			/\*\/\}\s*<OrbitDragGhost center=\{target\} from=\{dragStart\} to=\{position\} \/>/
		)
		expect(handles).not.toMatch(/dragging && \(\s*<OrbitDragGhost/)
	})

	it('moves the height only along the turn arc, catching on level', () => {
		expect(handles).toMatch(
			/const dragArc = [\s\S]*?withDetent\(\s*orbitAtRay\(ray, target, position, \{\s*heightOnly: true,\s*snap: shiftKey\s*\}\)/
		)
		expect(handles).toMatch(
			/const dragKnob = [\s\S]*?withDetent\(\s*orbitAtRay\(ray, target, position, \{ snap: shiftKey \}\)/
		)
		// Shift's steps instead of the catch.
		expect(handles).toMatch(/if \(snap\) return next/)
	})

	it('keeps the sphere a moment after the pointer leaves a part', () => {
		expect(handles).toMatch(
			/leaving\.current = setTimeout\(\s*\(\) => setHovered\(\(current\) => \(current === part \? null : current\)\),\s*HOVER_LINGER_MS\s*\)/
		)
		expect(handles).toMatch(
			/clearTimeout\(leaving\.current\)\s*if \(isHovered\) return setHovered\(part\)/
		)
	})

	it('shows a drag’s ghost at once, so letting go fades it from whole', () => {
		expect(read('orbit-sphere-guide.tsx')).toMatch(
			/useFade\(from \? 1 : 0, from \? 0 : GHOST_FADE_MS,/
		)
	})

	it('takes no press on the turn arc while it is not shown', () => {
		expect(handles).toMatch(
			/\{lit && \(\s*<EditorHandle\s+position=\{position\}\s+label=\{`Height: \$\{height\}`\}/
		)
	})

	it('hides the knob behind the model, and no other dot', () => {
		expect(handles.match(/hideBehindModel/g)).toHaveLength(1)
		expect(handles).toMatch(
			/shape=\{\{ kind: 'dot', minRadius: bodyRadius \}\}\s*hideBehindModel/
		)
	})

	it('names the knob after the camera', () => {
		expect(handles).toMatch(/label=\{`\$\{name\}: \$\{turn\}, \$\{height\}`\}/)
		expect(drawing).toMatch(/name=\{shown\.name\}/)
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
