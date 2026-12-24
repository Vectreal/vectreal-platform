// @vitest-environment jsdom
import { Accordion } from '@shared/components/ui/accordion'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'

import {
	PublicationSection,
	type PublicationSectionProps
} from './publication-section'

const unpublish = {
	ask: vi.fn(),
	isDisabled: false,
	isReturningFocus: () => false,
	dialog: null
}
const onPublishAgain = vi.fn(async () => undefined)
const renderSection = (props: Partial<PublicationSectionProps> = {}) =>
	render(
		<Accordion type="multiple" defaultValue={['publication']}>
			<PublicationSection
				rights={{ canPublish: true, canUnpublish: true }}
				onPublishAgain={onPublishAgain}
				hasChanges={false}
				isPublishing={false}
				unpublish={unpublish}
				{...props}
			/>
		</Accordion>
	)
const button = (name: string) => screen.queryByRole('button', { name })

it('builds the live file again', async () => {
	renderSection()
	await act(async () => fireEvent.click(button('Publish again')!))
	expect(onPublishAgain).toHaveBeenCalledOnce()
})

it('is off while a publish runs', () => {
	renderSection({
		isPublishing: true,
		unpublish: { ...unpublish, isDisabled: true }
	})
	expect(button('Publish again')).toBeDisabled()
	expect(button('Unpublish')).toBeDisabled()
})

it('says why the file cannot be built, and can still unpublish', () => {
	renderSection({ disabledReason: 'The model is not ready yet.' })
	expect(button('Publish again')).toBeDisabled()
	expect(screen.getByText('The model is not ready yet.')).toBeTruthy()
	fireEvent.click(button('Unpublish')!)
	expect(unpublish.ask).toHaveBeenCalledOnce()
})

it('offers only what the role may do', () => {
	renderSection({ rights: { canPublish: false, canUnpublish: true } })
	expect(button('Publish again')).toBeNull()
	expect(button('Unpublish')).not.toBeNull()
})

it('takes focus back once the publish it started ends', async () => {
	renderSection()
	// The button is off meanwhile, which leaves focus on the page.
	await act(async () => fireEvent.click(button('Publish again')!))
	expect(document.activeElement).toBe(button('Publish again'))
})

it('says that waiting changes go with the file', () => {
	renderSection({ hasChanges: true })
	expect(screen.getByText(/publishes your latest changes with it/)).toBeTruthy()
})
