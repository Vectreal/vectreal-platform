// @vitest-environment jsdom
/**
 * Which variant the viewer puts on its model, from the host's choice and the
 * `set_material_variant` command. The switching itself is `@vctrl/core`'s,
 * tested there; here it only records what it was asked to show.
 */
import { act, renderHook } from '@testing-library/react'
import { Object3D } from 'three'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { useMaterialVariants } from './use-material-variants'

import type { ViewerInteractionEvent } from '../types/viewer-interactions'

const core = vi.hoisted(() => ({
	listed: new Map<object, string[]>(),
	applied: [] as [object, null | string][]
}))

vi.mock('@vctrl/core', () => ({
	listMaterialVariants: (model: object) => core.listed.get(model) ?? [],
	applyMaterialVariant: (model: object, name: null | string) => {
		// As core does: a name the model does not list changes nothing.
		if (name !== null && !core.listed.get(model)?.includes(name)) return false
		core.applied.push([model, name])
		return true
	}
}))

function chair(variants = ['Mango', 'Peacock']): Object3D {
	const model = new Object3D()
	core.listed.set(model, variants)
	return model
}

function arrange(initial: {
	model?: Object3D
	displayedModel?: Object3D
	variant?: null | string
}) {
	const onInteractionEvent = vi.fn<(event: ViewerInteractionEvent) => void>()
	const redraw = vi.fn()
	const hook = renderHook(
		(props: typeof initial) =>
			useMaterialVariants({ ...props, onInteractionEvent, redraw }),
		{ initialProps: initial }
	)
	return { ...hook, onInteractionEvent, redraw }
}

const shownOn = (model: object) =>
	core.applied.filter(([target]) => target === model).at(-1)?.[1]

beforeEach(() => {
	core.listed.clear()
	core.applied.length = 0
})

describe('the material variant the viewer shows', () => {
	it('shows the host’s variant and announces the names with it', () => {
		const model = chair()
		const { result, onInteractionEvent, redraw } = arrange({
			model,
			variant: 'Peacock'
		})

		expect(result.current.variants).toEqual(['Mango', 'Peacock'])
		expect(shownOn(model)).toBe('Peacock')
		expect(redraw).toHaveBeenCalled()
		expect(onInteractionEvent).toHaveBeenCalledExactlyOnceWith({
			type: 'material_variant_changed',
			variant: 'Peacock',
			variants: ['Mango', 'Peacock']
		})
	})

	it('shows the file’s own materials for a name the model does not list', () => {
		const model = chair()
		const { result } = arrange({ model, variant: 'Walnut' })

		expect(result.current.shown).toBeNull()
		expect(shownOn(model)).toBeNull()
	})

	it('switches on a command, and ignores one naming no variant', () => {
		const model = chair()
		const { result, onInteractionEvent } = arrange({ model })

		act(() => {
			result.current.execute({ type: 'set_material_variant', variant: 'Mango' })
		})
		expect(shownOn(model)).toBe('Mango')
		expect(onInteractionEvent).toHaveBeenLastCalledWith(
			expect.objectContaining({ variant: 'Mango' })
		)

		act(() => {
			result.current.execute({
				type: 'set_material_variant',
				variant: 'Walnut'
			})
		})
		expect(result.current.shown).toBe('Mango')

		act(() => {
			result.current.execute({ type: 'set_material_variant', variant: null })
		})
		expect(shownOn(model)).toBeNull()
	})

	it('goes back to the host’s choice when the host picks again or a new model arrives', () => {
		const model = chair()
		const { result, rerender } = arrange({ model, variant: 'Mango' })
		act(() => {
			result.current.execute({
				type: 'set_material_variant',
				variant: 'Peacock'
			})
		})

		rerender({ model, variant: null })
		expect(result.current.shown).toBeNull()

		act(() => {
			result.current.execute({
				type: 'set_material_variant',
				variant: 'Peacock'
			})
		})
		const next = chair()
		rerender({ model: next, variant: null })
		expect(shownOn(next)).toBeNull()
	})

	it('holds a command sent before the model for the first model only', () => {
		const { result, rerender } = arrange({})
		act(() => {
			result.current.execute({
				type: 'set_material_variant',
				variant: 'Peacock'
			})
		})

		const model = chair()
		rerender({ model })
		expect(shownOn(model)).toBe('Peacock')

		const next = chair()
		rerender({ model: next })
		expect(shownOn(next)).toBeNull()
	})

	it('shows the host’s choice again when it comes back to an earlier one', () => {
		const model = chair()
		const { result, rerender } = arrange({ model, variant: 'Mango' })
		act(() => {
			result.current.execute({
				type: 'set_material_variant',
				variant: 'Peacock'
			})
		})

		rerender({ model, variant: null })
		rerender({ model, variant: 'Mango' })
		expect(result.current.shown).toBe('Mango')
	})

	it('tells a host that heard of variants when a model without any replaces them', () => {
		const { rerender, onInteractionEvent } = arrange({ model: chair() })
		rerender({ model: new Object3D() })

		expect(onInteractionEvent).toHaveBeenLastCalledWith({
			type: 'material_variant_changed',
			variant: null,
			variants: []
		})
	})

	it('drops a command’s choice once another model has arrived, even when the first comes back', () => {
		const model = chair()
		const { result, rerender } = arrange({ model })
		act(() => {
			result.current.execute({ type: 'set_material_variant', variant: 'Mango' })
		})

		rerender({ model: chair() })
		rerender({ model })
		expect(result.current.shown).toBeNull()
	})

	it('puts the same variant on the rendition drawn in the model’s place', () => {
		const model = chair()
		const displayedModel = chair()
		const { result, onInteractionEvent } = arrange({
			model,
			displayedModel,
			variant: 'Mango'
		})

		expect(shownOn(displayedModel)).toBe('Mango')
		expect(result.current.shown).toBe('Mango')
		expect(onInteractionEvent).toHaveBeenCalledExactlyOnceWith({
			type: 'material_variant_changed',
			variant: 'Mango',
			variants: ['Mango', 'Peacock']
		})
	})

	it('reports what a rendition without the variant draws, and the variant again once it goes', () => {
		const model = chair()
		const { result, rerender, onInteractionEvent } = arrange({
			model,
			variant: 'Mango'
		})
		onInteractionEvent.mockClear()

		const displayedModel = new Object3D()
		rerender({ model, displayedModel, variant: 'Mango' })
		expect(result.current).toMatchObject({ shown: null, variants: [] })
		expect(shownOn(displayedModel)).toBeNull()
		expect(shownOn(model)).toBe('Mango')
		expect(onInteractionEvent).toHaveBeenLastCalledWith({
			type: 'material_variant_changed',
			variant: null,
			variants: []
		})

		rerender({ model, variant: 'Mango' })
		expect(result.current.shown).toBe('Mango')
		expect(onInteractionEvent).toHaveBeenLastCalledWith({
			type: 'material_variant_changed',
			variant: 'Mango',
			variants: ['Mango', 'Peacock']
		})
	})

	it('reports a rendition’s own materials when it lists other names only', () => {
		const model = chair()
		const displayedModel = chair(['Peacock'])
		const { result, onInteractionEvent } = arrange({
			model,
			displayedModel,
			variant: 'Mango'
		})

		expect(shownOn(displayedModel)).toBeNull()
		expect(result.current).toMatchObject({ shown: null, variants: ['Peacock'] })
		expect(onInteractionEvent).toHaveBeenLastCalledWith({
			type: 'material_variant_changed',
			variant: null,
			variants: ['Peacock']
		})
	})

	it('announces nothing again for a rendition that lists the same names', () => {
		const model = chair()
		const { rerender, onInteractionEvent } = arrange({
			model,
			variant: 'Mango'
		})
		rerender({ model, displayedModel: chair(), variant: 'Mango' })

		expect(onInteractionEvent).toHaveBeenCalledOnce()
	})

	it('touches and announces nothing for a model without variants', () => {
		const model = new Object3D()
		const { onInteractionEvent, redraw } = arrange({ model, variant: 'Mango' })

		expect(core.applied).toEqual([])
		expect(redraw).not.toHaveBeenCalled()
		expect(onInteractionEvent).not.toHaveBeenCalled()
	})

	it('keeps one executor for the whole life of the viewer', () => {
		const { result, rerender } = arrange({ model: chair() })
		const first = result.current.execute
		rerender({ model: chair(), variant: 'Mango' })

		expect(result.current.execute).toBe(first)
	})
})

describe('a switch of variant waits for `fade` to show it', () => {
	function arrangeFading(initial: {
		model?: Object3D
		variant?: null | string
	}) {
		const shows: (() => void)[] = []
		const fade = vi.fn((show: () => void) => {
			shows.push(show)
		})
		const hook = renderHook(
			(props: typeof initial) =>
				useMaterialVariants({ ...props, redraw: vi.fn(), fade }),
			{ initialProps: initial }
		)
		return { ...hook, fade, shows }
	}

	it('shows the variant a model opens on at once, with no fade', () => {
		const model = chair()
		const { fade } = arrangeFading({ model, variant: 'Peacock' })
		expect(shownOn(model)).toBe('Peacock')
		expect(fade).not.toHaveBeenCalled()
	})

	it('keeps the model as it is until the fade shows the switch', () => {
		const model = chair()
		const { result, rerender, shows } = arrangeFading({
			model,
			variant: 'Mango'
		})
		rerender({ model, variant: 'Peacock' })
		expect(shownOn(model)).toBe('Mango')
		expect(result.current.shown).toBe('Mango')

		act(() => shows.at(-1)?.())
		expect(shownOn(model)).toBe('Peacock')
		expect(result.current.shown).toBe('Peacock')
	})

	it('fades a switch made by the command as one made by the host', () => {
		const model = chair()
		const { result, shows } = arrangeFading({ model, variant: 'Mango' })
		act(() =>
			result.current.execute({
				type: 'set_material_variant',
				variant: 'Peacock'
			})
		)
		expect(shownOn(model)).toBe('Mango')
		act(() => shows.at(-1)?.())
		expect(shownOn(model)).toBe('Peacock')
	})

	it('shows what is wanted when the fade lands, not what was asked first', () => {
		const model = chair()
		const { result, rerender, shows } = arrangeFading({
			model,
			variant: 'Mango'
		})
		rerender({ model, variant: 'Peacock' })
		// Taken back before the frame was copied.
		rerender({ model, variant: 'Mango' })
		act(() => shows[0]())
		expect(shownOn(model)).toBe('Mango')
		expect(result.current.shown).toBe('Mango')
	})

	it('shows a new model at once, then fades its own switches', () => {
		const first = chair()
		const { rerender, fade } = arrangeFading({ model: first, variant: 'Mango' })
		const second = chair()
		rerender({ model: second, variant: 'Peacock' })
		expect(shownOn(second)).toBe('Peacock')
		expect(fade).not.toHaveBeenCalled()

		// Its own switches fade, as the first model's did.
		rerender({ model: second, variant: 'Mango' })
		expect(fade).toHaveBeenCalledOnce()
		expect(shownOn(second)).toBe('Peacock')
	})
})
