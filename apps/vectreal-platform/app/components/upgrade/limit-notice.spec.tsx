// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { createRoutesStub } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { LimitNotice } from './limit-notice'

import type { UpgradeAction } from '../../lib/domain/billing/upgrade-action'

const capture = vi.fn()
vi.mock('../../lib/posthog/posthog-react', () => ({
	usePostHog: () => ({ capture })
}))

const checkoutBodies: unknown[] = []

function renderNotice(upgrade: UpgradeAction | null) {
	const Stub = createRoutesStub([
		{
			path: '/dashboard/projects/new',
			Component: () => (
				<LimitNotice
					title="Projects limit reached"
					body="Free includes 1 project. Team gives you unlimited projects."
					upgrade={upgrade}
					limitKey="projects_total"
					plan="free"
					actionAttempted="project_create"
				/>
			)
		},
		{
			path: '/api/billing/checkout',
			action: async ({ request }) => {
				checkoutBodies.push(await request.json())
				return { success: false, error: 'Team can’t be bought here right now.' }
			}
		},
		{ path: '/contact', Component: () => <p>contact page</p> },
		{ path: '/dashboard/billing', Component: () => <p>billing page</p> },
		{
			path: '/dashboard/billing/upgrade',
			Component: () => <p>upgrade page</p>
		}
	])
	render(<Stub initialEntries={['/dashboard/projects/new']} />)
}

beforeEach(() => {
	capture.mockClear()
	checkoutBodies.length = 0
})

describe('LimitNotice', () => {
	it('says what was reached and what the next plan gives', () => {
		renderNotice(null)

		expect(screen.getByText('Projects limit reached')).toBeTruthy()
		expect(
			screen.getByText(
				'Free includes 1 project. Team gives you unlimited projects.'
			)
		).toBeTruthy()
		expect(screen.queryByRole('button')).toBeNull()
		expect(screen.queryByRole('link')).toBeNull()
	})

	it('starts checkout for Team, monthly, in one press', async () => {
		renderNotice({
			kind: 'checkout',
			plan: 'business',
			href: '/dashboard/billing/upgrade?plan=business'
		})

		fireEvent.click(screen.getByRole('button', { name: 'Upgrade to Team' }))

		expect(await screen.findByRole('alert')).toHaveProperty(
			'textContent',
			'Team can’t be bought here right now.'
		)
		expect(checkoutBodies).toEqual([
			{ planId: 'business', billingPeriod: 'monthly' }
		])
		expect(capture).toHaveBeenCalledWith('plan_upgrade_started', {
			from_plan: 'free',
			to_plan: 'business',
			billing_period: 'monthly',
			trigger: 'limit_notice'
		})
	})

	it.each([
		[
			{
				kind: 'change',
				plan: 'business',
				href: '/dashboard/billing/upgrade?plan=business'
			},
			'Change to Team',
			'upgrade page'
		],
		[
			{ kind: 'contact', plan: 'enterprise', href: '/contact' },
			'Talk to us about Enterprise',
			'contact page'
		],
		[
			{ kind: 'billing', plan: null, href: '/dashboard/billing' },
			'Update payment',
			'billing page'
		]
	] as const)(
		'opens the page a %o action names',
		async (upgrade, label, page) => {
			renderNotice(upgrade)

			fireEvent.click(screen.getByRole('link', { name: label }))

			expect(await screen.findByText(page)).toBeTruthy()
			expect(checkoutBodies).toEqual([])
		}
	)

	it('reports the limit once, with the action it offered', () => {
		renderNotice({ kind: 'contact', plan: 'business', href: '/contact' })

		expect(capture).toHaveBeenCalledTimes(1)
		expect(capture).toHaveBeenCalledWith('limit_gate_shown', {
			limit_key: 'projects_total',
			plan: 'free',
			action_attempted: 'project_create',
			upgrade_kind: 'contact'
		})
	})
})
