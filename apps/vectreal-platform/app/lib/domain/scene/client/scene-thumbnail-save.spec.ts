import { describe, expect, it } from 'vitest'

import { planThumbnailForSave } from './scene-thumbnail-save'

const meta = (thumbnailUrl: string) => ({
	name: 'Scene',
	description: '',
	thumbnailUrl
})

const storedId = 'a1'
const stored = `/api/scenes/s1/thumbnail/${storedId}`
const captured = 'data:image/webp;base64,AAAA'

describe('planThumbnailForSave', () => {
	it('uploads the image captured in this session', () => {
		const plan = planThumbnailForSave({
			sceneMetaState: meta(captured),
			lastSavedSceneMeta: meta(''),
			frameChanged: false,
			reusableThumbnailAssetId: storedId,
			storedThumbnailHasSizes: true
		})

		expect(plan.capturedThumbnail).toBe(captured)
		expect(plan.needsCapture).toBe(false)
	})

	it('never leaves a data URL as the value to commit', () => {
		const plan = planThumbnailForSave({
			sceneMetaState: meta(captured),
			lastSavedSceneMeta: meta(captured),
			frameChanged: false,
			reusableThumbnailAssetId: storedId,
			storedThumbnailHasSizes: true
		})

		expect(plan.fallbackThumbnailUrl).toBe('')
	})

	it('falls back to the last stored URL when the upload fails', () => {
		const plan = planThumbnailForSave({
			sceneMetaState: meta(captured),
			lastSavedSceneMeta: meta(stored),
			frameChanged: false,
			reusableThumbnailAssetId: storedId,
			storedThumbnailHasSizes: true
		})

		expect(plan.fallbackThumbnailUrl).toBe(stored)
	})

	it('captures when the scene has no thumbnail at all', () => {
		const plan = planThumbnailForSave({
			sceneMetaState: meta(''),
			lastSavedSceneMeta: null,
			frameChanged: false,
			reusableThumbnailAssetId: storedId,
			storedThumbnailHasSizes: true
		})

		expect(plan.needsCapture).toBe(true)
	})

	it('recaptures when the opening frame moved', () => {
		const plan = planThumbnailForSave({
			sceneMetaState: meta(stored),
			lastSavedSceneMeta: meta(stored),
			frameChanged: true,
			reusableThumbnailAssetId: storedId,
			storedThumbnailHasSizes: true
		})

		expect(plan.needsCapture).toBe(true)
	})

	it('drops a pending capture for a fresh one when the frame changed', () => {
		const plan = planThumbnailForSave({
			sceneMetaState: meta(captured),
			lastSavedSceneMeta: meta(stored),
			frameChanged: true,
			reusableThumbnailAssetId: storedId,
			storedThumbnailHasSizes: true
		})

		expect(plan.capturedThumbnail).toBeNull()
		expect(plan.needsCapture).toBe(true)
		expect(plan.fallbackThumbnailUrl).toBe(stored)
	})

	it('leaves a stored thumbnail alone when nothing changed', () => {
		const plan = planThumbnailForSave({
			sceneMetaState: meta(stored),
			lastSavedSceneMeta: meta(stored),
			frameChanged: false,
			reusableThumbnailAssetId: storedId,
			storedThumbnailHasSizes: true
		})

		expect(plan.needsCapture).toBe(false)
		expect(plan.capturedThumbnail).toBeNull()
		expect(plan.fallbackThumbnailUrl).toBe(stored)
	})
	/*
	  A save into another project gets nothing back as reusable, and a stored
	  thumbnail lives in the old project. Relinked, it names an asset the new
	  project does not own, and the save refuses the whole commit.
	*/
	it('recaptures rather than relink a thumbnail the server does not list', () => {
		const plan = planThumbnailForSave({
			sceneMetaState: meta(stored),
			lastSavedSceneMeta: meta(stored),
			frameChanged: false,
			reusableThumbnailAssetId: undefined,
			storedThumbnailHasSizes: true
		})

		expect(plan.needsCapture).toBe(true)
		expect(plan.fallbackThumbnailUrl).toBe('')
	})

	it('commits none, not the old URL, when that recapture fails to upload', () => {
		const plan = planThumbnailForSave({
			sceneMetaState: meta(captured),
			lastSavedSceneMeta: meta(stored),
			frameChanged: false,
			reusableThumbnailAssetId: 'some-other-thumbnail',
			storedThumbnailHasSizes: true
		})

		expect(plan.fallbackThumbnailUrl).toBe('')
	})

	it('takes a fresh capture to replace a stored thumbnail saved without sizes', () => {
		const plan = planThumbnailForSave({
			sceneMetaState: meta(stored),
			lastSavedSceneMeta: meta(stored),
			frameChanged: false,
			reusableThumbnailAssetId: storedId,
			storedThumbnailHasSizes: false
		})

		expect(plan.needsCapture).toBe(true)
		// Kept to fall back on if the capture fails.
		expect(plan.fallbackThumbnailUrl).toBe(stored)
	})

	it('keeps a stored thumbnail that still paints the frame over a stale capture', () => {
		// Taken again only for lacking sizes; should that capture fail, the
		// stored image of this frame beats one of a frame since left.
		const plan = planThumbnailForSave({
			sceneMetaState: meta(captured),
			lastSavedSceneMeta: meta(stored),
			frameChanged: false,
			pendingCaptureIsCurrent: false,
			reusableThumbnailAssetId: storedId,
			storedThumbnailHasSizes: false
		})

		expect(plan.needsCapture).toBe(true)
		expect(plan.pendingCapture).toBeNull()
		expect(plan.fallbackThumbnailUrl).toBe(stored)
	})
})
