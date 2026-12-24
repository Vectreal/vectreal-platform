import { createRoutesStub } from 'react-router'

import { LimitNotice } from './limit-notice'

import type { UpgradeAction } from '../../lib/domain/billing/upgrade-action'
import type { Meta, StoryObj } from '@storybook/react-vite'

/**
 * Where a limit is reached, with the one thing to do about it. Each story is
 * one action the server can offer; the words come from `describeLimitReached`.
 * Checkout needs a data router for its request, hence the stub.
 */
function InRouter({
	upgrade,
	title = 'Projects limit reached',
	body = 'Free includes 1 project. Team gives you unlimited projects.'
}: {
	upgrade: UpgradeAction | null
	title?: string
	body?: string
}) {
	const Stub = createRoutesStub([
		{
			path: '/',
			Component: () => (
				<div className="max-w-form-drawer">
					<LimitNotice
						title={title}
						body={body}
						upgrade={upgrade}
						limitKey="projects_total"
						plan="free"
						actionAttempted="storybook"
					/>
				</div>
			)
		}
	])
	return <Stub />
}

const meta = {
	title: 'Upgrade/Limit notice',
	component: InRouter,
	parameters: { layout: 'padded' }
} satisfies Meta<typeof InRouter>

export default meta
type Story = StoryObj<typeof meta>

/** No subscription yet, Team on sale: one press to Stripe. */
export const Checkout: Story = {
	args: {
		upgrade: {
			kind: 'checkout',
			plan: 'business',
			href: '/dashboard/billing/upgrade?plan=business'
		}
	}
}

/** A subscription already: the upgrade page, where the change is confirmed. */
export const Change: Story = {
	args: {
		upgrade: {
			kind: 'change',
			plan: 'business',
			href: '/dashboard/billing/upgrade?plan=business'
		}
	}
}

/** Team not sold here yet, which is today's state until its prices exist. */
export const ContactTeam: Story = {
	args: { upgrade: { kind: 'contact', plan: 'business', href: '/contact' } }
}

export const ContactEnterprise: Story = {
	args: {
		title: 'Published scenes limit reached',
		body: 'Team includes 100 published scenes. Enterprise sets your limits with you.',
		upgrade: { kind: 'contact', plan: 'enterprise', href: '/contact' }
	}
}

export const PaymentRequired: Story = {
	args: {
		title: 'API key management is temporarily unavailable',
		body: 'This organization currently cannot manage API keys. Check billing state or organization access and try again.',
		upgrade: { kind: 'billing', plan: null, href: '/dashboard/billing' }
	}
}

/** A member of someone else's organization: told, with nothing to press. */
export const NothingToPress: Story = {
	args: { upgrade: null }
}
