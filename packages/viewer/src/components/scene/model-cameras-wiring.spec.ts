import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

const read = (path: string) => readFileSync(join(__dirname, path), 'utf8')

describe("the model's own cameras", () => {
	it('are read once per model, after it is drawn', () => {
		const model = read('scene-model.tsx')
		expect(model).toMatch(
			/useFrame\(\(\) => \{\s*if \(!onModelCameras \|\| !frame \|\| camerasReportedFor\.current === frame\.key\)/
		)
		// Recorded before reporting, so a model is reported once, not every frame.
		expect(model).toMatch(
			/camerasReportedFor\.current = frame\.key\s*onModelCameras\(\s*readModelCameras\(\s*object,\s*animations \?\? \[\]/
		)
	})

	it('reach SceneModel with the clips that may move them', () => {
		const viewer = read('../../vectreal-viewer.tsx')
		expect(viewer).toContain('animations={animations}')
		expect(viewer).toContain('onModelCameras={onModelCameras}')
	})
})
