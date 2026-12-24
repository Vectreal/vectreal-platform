import { MemoryRouter } from 'react-router'

import { DetailPanelSection } from './detail-panel-section'
import { RowList, RowListItem } from './row-list'

import type { Meta, StoryObj } from '@storybook/react-vite'

const meta = {
	title: 'Layout/Row list',
	parameters: { layout: 'padded' },
	decorators: [
		(Story) => (
			<MemoryRouter>
				<Story />
			</MemoryRouter>
		)
	]
} satisfies Meta

export default meta
type Story = StoryObj<typeof meta>

/** Rows that lead somewhere, one of them with a name longer than a phone. */
export const Links: Story = {
	render: () => (
		<DetailPanelSection surface="raised" className="py-2">
			<RowList>
				<RowListItem
					to="/nordform"
					title="Nordform"
					detail="4 members • 3 projects • Team plan"
					aside="Owner"
				/>
				<RowListItem
					to="/long"
					title="Donaudampfschifffahrtsgesellschaftskapitänsmöbel GmbH"
					detail="12 members • 28 projects • Enterprise plan"
					aside="Admin"
				/>
				<RowListItem
					to="/lena"
					title="Lena's organization"
					detail="1 member • 1 project • Free plan"
					aside="Owner"
				/>
			</RowList>
		</DetailPanelSection>
	)
}
