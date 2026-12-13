import { describe, expect, it } from 'vitest'

import { controlsSwitches } from './controls-switches'

const cameraWithNoPan = { zoom: true, pan: false }
const cameraWithNoZoom = { zoom: false, pan: true }

describe('the zoom and pan a visitor gets', () => {
	it('are the camera’s own while the host sets neither', () => {
		expect(controlsSwitches(cameraWithNoPan, null)).toEqual(cameraWithNoPan)
	})

	it('keep the camera’s pan when the host sets only zoom', () => {
		expect(controlsSwitches(cameraWithNoPan, { zoom: false })).toEqual({
			zoom: false,
			pan: false
		})
	})

	it('keep the camera’s zoom when the host sets only pan', () => {
		expect(controlsSwitches(cameraWithNoZoom, { pan: false })).toEqual({
			zoom: false,
			pan: false
		})
	})

	it('take each switch the host set, over the camera’s', () => {
		expect(
			controlsSwitches(cameraWithNoZoom, { zoom: true, pan: false })
		).toEqual({ zoom: true, pan: false })
	})
})
