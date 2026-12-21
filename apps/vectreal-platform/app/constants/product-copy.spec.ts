import { describe, expect, it } from 'vitest'

import { PLAN_ENTITLEMENTS } from './plan-config'
import {
	describeLimitReached,
	ENTITLEMENT_DISPLAY_LABELS,
	EVERY_PLAN_INCLUDES,
	OFFERED_PLANS,
	PLAN_COMPARISON_ROWS,
	PLAN_OFFER_DESCRIPTIONS,
	PRICING_PAGE_COPY,
	upgradeActionLabel
} from './product-copy'

/**
 * The four offer descriptions, pinned whole.
 *
 * Nothing guarded these numbers before. The `present` claims over
 * `plan-config.ts` pinned `storage_bytes_per_scene` and `api_keys_per_org`,
 * which these sentences never mention, and a claim is a whole-file substring
 * test anyway: it pins a multiset of literals, never a mapping from plan to
 * value. All but two are gone now, for that reason. The survivors are the two
 * `null`s: each of those pages still writes Enterprise's own value by hand,
 * because it formats as "Custom" or "Unlimited" and neither fits the sentence.
 * The numbers are read from `PLAN_LIMITS` now, so the mapping cannot be wrong,
 * and this is the first thing that has ever asserted the sentences themselves.
 *
 * Without it, reading them from the config would rewrite published copy in
 * silence - these four strings are the `description` of every schema.org
 * `Offer` and the whole `## Pricing` section of `/llms.txt`. So the red is the
 * point, and the instruction sits in the assertion message rather than up here,
 * because that is what a person sees at the moment they update the string.
 *
 * It pins numbers, not meaning. Free's sentence advertises community support
 * and Team's priority support; both are entitlement claims, and flipping the
 * entitlements behind them leaves this green.
 *
 */
describe('PLAN_OFFER_DESCRIPTIONS', () => {
	it('states the plan numbers the config holds', () => {
		expect(
			PLAN_OFFER_DESCRIPTIONS,
			'A plan number moved. The sentence below already carries the new number, because it reads PLAN_LIMITS - so read the whole sentence before updating this string. The claim wrapped around the number may no longer be true.'
		).toEqual({
			free: '3 live scenes, 10 scenes, 1 project and 500 MB storage. Embed API keys and community support included. Embedded scenes carry a small Vectreal badge. No credit card required.',
			business:
				'100 live scenes, 100 GB storage, unlimited projects and unlimited seats with role-based access. No Vectreal badge on embedded scenes, and priority support.',
			enterprise:
				'Live scenes and storage sized to your needs, and a dedicated support channel. From €390 a month, by quote.'
		})
	})
})

describe('claims the copy makes about the plans', () => {
	/*
	  "Every plan includes upload, optimization, publishing, embedding, domain
	  control and API keys" is said once under the plans instead of as a row
	  per entitlement. Taking one of them off a plan must fail here, or the
	  sentence goes on promising it.

	  Mutation gate: set `embed_domain_allowlist: false` on free and this goes
	  red.
	*/
	it('every offered plan grants what the line under the plans promises', () => {
		for (const plan of OFFERED_PLANS) {
			for (const key of EVERY_PLAN_INCLUDES) {
				expect(PLAN_ENTITLEMENTS[plan][key], `${plan} ${key}`).toBe(true)
			}
		}
		expect(PRICING_PAGE_COPY.everyPlanIncludes).toBe(
			'Every plan includes upload, optimization, publishing, embedding, domain control and API keys.'
		)
	})

	/*
	  The comparison shows only rows where the plans differ. A row that reads
	  the same for every plan belongs in the line under the plans instead.
	*/
	it('compares only what differs between the plans', () => {
		for (const { label, values } of PLAN_COMPARISON_ROWS) {
			expect(new Set(Object.values(values)).size, label).toBeGreaterThan(1)
		}
	})

	/*
	  Pinned whole: the numbers are read from PLAN_LIMITS, so a limit change
	  reaches the published table without anyone reading it.
	*/
	it('states the plan numbers the config holds', () => {
		expect(PLAN_COMPARISON_ROWS).toEqual([
			{
				label: 'Live scenes',
				values: {
					free: '3',
					business: '100',
					enterprise: 'Set to your traffic'
				}
			},
			{
				label: 'Projects',
				values: { free: '1', business: 'Unlimited', enterprise: 'Unlimited' }
			},
			{
				label: 'Seats and roles',
				values: {
					free: '1 seat',
					business: 'Unlimited, no per-seat price',
					enterprise: 'Unlimited, no per-seat price'
				}
			},
			{
				label: 'Vectreal badge on embeds',
				values: { free: 'Yes', business: 'No', enterprise: 'No' }
			},
			{
				label: 'Support',
				values: {
					free: 'Community and email',
					business: 'Priority',
					enterprise: 'Dedicated'
				}
			}
		])
	})
})

/*
  `getUnlockedEntitlementLabels` maps keys straight onto these labels, so two
  keys sharing one would render the same row twice on both billing pages. That
  is not hypothetical: `optimization_preset_low` and `_medium` carried
  byte-identical labels until #809 deleted the second, and the upgrade page
  dedupped at render time because of it. Asserting uniqueness here is cheaper
  than defending against it there, and it is the reason that dedup is gone.
*/
describe('ENTITLEMENT_DISPLAY_LABELS', () => {
	it('gives every entitlement a label of its own', () => {
		const counts = new Map<string, number>()
		for (const label of Object.values(ENTITLEMENT_DISPLAY_LABELS)) {
			counts.set(label, (counts.get(label) ?? 0) + 1)
		}

		const shared = [...counts]
			.filter(([, count]) => count > 1)
			.map(([label]) => label)

		expect(shared).toEqual([])
	})
})

describe('describeLimitReached', () => {
	it('names the limit, what the plan includes and what Team gives', () => {
		expect(
			describeLimitReached({
				limitKey: 'scenes_total',
				limit: 10,
				plan: 'free',
				upgradeTo: 'business'
			})
		).toEqual({
			title: 'Scenes limit reached',
			body: 'Free includes 10 scenes. Team gives you 2,000 scenes.'
		})
	})

	it('reads a size as a size, and one of something in the singular', () => {
		expect(
			describeLimitReached({
				limitKey: 'storage_bytes_total',
				limit: 500_000_000,
				plan: 'free',
				upgradeTo: 'business'
			}).body
		).toBe('Free includes 500 MB of storage. Team gives you 100 GB of storage.')
		expect(
			describeLimitReached({
				limitKey: 'projects_total',
				limit: 1,
				plan: 'free',
				upgradeTo: 'business'
			}).body
		).toBe('Free includes 1 project. Team gives you unlimited projects.')
	})

	it('states the organization’s own limit, override included', () => {
		expect(
			describeLimitReached({
				limitKey: 'folders_total',
				limit: 40,
				plan: 'free',
				upgradeTo: 'business'
			}).body
		).toBe('Free includes 40 folders. Team gives you 5,000 folders.')
	})

	it('hands Enterprise to a conversation, and says nothing above it', () => {
		const team = {
			limitKey: 'scenes_published_concurrent',
			limit: 100,
			plan: 'business'
		} as const
		expect(
			describeLimitReached({ ...team, upgradeTo: 'enterprise' }).body
		).toBe(
			'Team includes 100 published scenes. Enterprise sets your limits with you.'
		)
		expect(describeLimitReached({ ...team, upgradeTo: null }).body).toBe(
			'Team includes 100 published scenes.'
		)
	})
})

describe('upgradeActionLabel', () => {
	it.each([
		['checkout', 'business', 'Upgrade to Team'],
		['change', 'business', 'Change to Team'],
		['contact', 'business', 'Talk to us about Team'],
		['contact', 'enterprise', 'Talk to us about Enterprise'],
		['billing', null, 'Update payment']
	] as const)('labels %s %s as "%s"', (kind, plan, label) => {
		expect(upgradeActionLabel(kind, plan)).toBe(label)
	})
})
