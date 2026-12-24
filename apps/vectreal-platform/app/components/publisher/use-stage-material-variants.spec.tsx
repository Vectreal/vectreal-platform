// @vitest-environment jsdom
/**
 * What the stage's viewer reports about material variants is about the model
 * it came with. The viewer says nothing for a model without variants, so the
 * last model's names must not outlive it.
 */
import { act, renderHook } from '@testing-library/react'
import { createStore, Provider } from 'jotai'
import { Object3D } from 'three'
import { describe, expect, it } from 'vitest'

import { stageMaterialVariantsAtom } from '../../lib/stores/publisher-config-store'
import { useStageMaterialVariants } from './use-stage-material-variants'

import type { ReactNode } from 'react'

describe('useStageMaterialVariants', () => {
	it('lists the report for the model on the stage, and nothing once another arrives', () => {
		const store = createStore()
		const chair = new Object3D()
		const { result, rerender } = renderHook(
			({ model }: { model: Object3D }) => useStageMaterialVariants(model),
			{
				initialProps: { model: chair },
				wrapper: ({ children }: { children: ReactNode }) => (
					<Provider store={store}>{children}</Provider>
				)
			}
		)

		act(() =>
			result.current({
				type: 'material_variant_changed',
				variant: 'Mango',
				variants: ['Mango', 'Peacock']
			})
		)
		expect(store.get(stageMaterialVariantsAtom)).toEqual({
			variant: 'Mango',
			variants: ['Mango', 'Peacock']
		})

		rerender({ model: new Object3D() })
		expect(store.get(stageMaterialVariantsAtom)).toEqual({
			variant: null,
			variants: []
		})
	})
})
