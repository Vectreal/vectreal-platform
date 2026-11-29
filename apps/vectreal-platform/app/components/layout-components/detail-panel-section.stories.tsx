import { Accordion } from '@shared/components/ui/accordion'
import { Button } from '@shared/components/ui/button'
import { ExternalLink } from 'lucide-react'

import { CONTENT_LINK_CLASS } from '../embed/heading-link'
import { DetailPanelSection } from './detail-panel-section'

import type { Meta, StoryObj } from '@storybook/react-vite'

/**
 * One titled block inside a detail panel. With `collapsible`, the section is
 * an item of the `Accordion` around it: its title opens and closes it, and
 * its hint says what is inside while it is closed.
 */
const meta = {
	title: 'Layout/Detail panel section',
	component: DetailPanelSection,
	parameters: { layout: 'padded' },
	decorators: [
		(Story) => (
			<div className="ds-raised w-80 rounded-2xl p-4">
				<Story />
			</div>
		)
	]
} satisfies Meta<typeof DetailPanelSection>

export default meta
type Story = StoryObj<typeof meta>

export const Plain: Story = {
	args: {
		title: 'Publishing',
		children: <p className="text-muted-foreground text-sm">Published 27 Nov.</p>
	}
}

/**
 * Four sections as a publish panel would hold them, Publishing and Access
 * open. Access's link sits at the end of its content, off the toggle row.
 */
export const Collapsible: Story = {
	args: { title: 'Publishing' },
	render: () => (
		<Accordion
			type="multiple"
			defaultValue={['publishing', 'access']}
			className="space-y-4"
		>
			<DetailPanelSection
				title="Publishing"
				collapsible={{ value: 'publishing', hint: 'Live · 27 Nov · 4.2 MB' }}
			>
				<p className="text-muted-foreground text-sm">
					Published 27 Nov, 14:02.
				</p>
			</DetailPanelSection>
			<DetailPanelSection
				title="Viewer"
				collapsible={{ value: 'viewer', hint: 'Loads on click · Info button' }}
			>
				<p className="text-muted-foreground text-sm">
					Visitors see this until they click.
				</p>
			</DetailPanelSection>
			<DetailPanelSection
				title="Access"
				collapsible={{ value: 'access', hint: 'Key "Shop" · 2 domains' }}
				action={
					<Button variant="ghost" size="sm" className={CONTENT_LINK_CLASS}>
						Project settings
						<ExternalLink />
					</Button>
				}
			>
				<p className="text-muted-foreground text-sm">shop.example.com</p>
			</DetailPanelSection>
			<DetailPanelSection
				title="Embed code"
				collapsible={{ value: 'code', hint: 'Ready to copy' }}
			>
				<p className="text-muted-foreground text-sm">{'<iframe …>'}</p>
			</DetailPanelSection>
		</Accordion>
	)
}
