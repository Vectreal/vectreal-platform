/**
 * The Publisher's stage holds the phone frame: the stage takes the classes and
 * container the frame needs, and the viewer and Look through's frame sit in
 * the frame's box, so the canvas renders at the phone's shape.
 *
 * A source guard: a route module cannot be imported by a test (it reads the
 * database at module scope), and `phone-frame.spec.tsx` keeps passing while
 * the route stops using what it tests.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

const source = readFileSync(
	join(
		import.meta.dirname,
		'../app/routes/publisher-page/publisher.$sceneId.tsx'
	),
	'utf8'
)

describe("the Publisher's stage holds the phone frame", () => {
	it('gives the stage what the frame needs', () => {
		expect(source).toMatch(
			/const \{\s*isPhoneFrame,\s*stageClassName,\s*stageStyle,\s*insetClassName: frameInsetClassName\s*\} = usePhoneFrameStage\(\)/
		)
		expect(source).toMatch(/\n\s*stageClassName,\n/)
		expect(source).toMatch(/style=\{stageStyle\}/)
	})

	it('centers the stage labels on the frame while it shows', () => {
		expect(
			source.match(
				/'md:pr-\[calc\(var\(--container-detail-panel\)\+1\.75rem\)\]',\s*\/\/[^\n]*\n\s*frameInsetClassName,/g
			)
		).toHaveLength(3)
	})

	it("puts the viewer and Look through's frame in the frame's box", () => {
		expect(source).toMatch(
			/<PhoneFrame active=\{isPhoneFrame\}>\s*<ClientVectrealViewer[\s\S]*<\/ClientVectrealViewer>\s*<LookThroughFrame \/>\s*<\/PhoneFrame>/
		)
	})
})
