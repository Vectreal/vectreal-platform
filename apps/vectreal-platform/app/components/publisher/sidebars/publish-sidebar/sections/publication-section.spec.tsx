// @vitest-environment jsdom
import { Accordion } from '@shared/components/ui/accordion'
import { fireEvent, render, screen } from '@testing-library/react'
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
const onPublishAgain = vi.fn()
const renderSection = (props: Partial<PublicationSectionProps> = {}) =>
	render(
		<Accordion type="multiple" defaultValue={['publication']}>
			<PublicationSection
				rights={{ canPublish: true, canUnpublish: true }}
				onPublishAgain={onPublishAgain}
				isPublishing={false}
				unpublish={unpublish}
				{...props}
			/>
		</Accordion>
	)
const button = (name: string) => screen.queryByRole('button', { name })

it('builds the live file again', () => {
	renderSection()
	fireEvent.click(button('Publish again')!)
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
