/**
 * Step definitions and motion variants for the onboarding flow.
 *
 * Steps collect optional profile data that helps personalize the experience.
 * All fields are nullable - any step can be skipped.
 */

import { Variants } from 'framer-motion'

// ─── Profile data shape ───────────────────────────────────────────────────────

export interface OnboardingProfile {
	name: string | null
	role: string | null
	useCase: string | null
	companyName: string | null
	referralSource: string | null
}

export type OnboardingProfileKey = keyof OnboardingProfile

// ─── Step types ───────────────────────────────────────────────────────────────

export interface PillOption {
	value: string
	label: string
}

interface BaseStep {
	title: string
	tagline: string
	fieldKey: OnboardingProfileKey
}

export interface PillStep extends BaseStep {
	inputType: 'pills'
	options: ReadonlyArray<PillOption>
}

export interface TextStep extends BaseStep {
	inputType: 'text'
	placeholder: string
	autoComplete: string
}

export type OnboardingStep = PillStep | TextStep

// ─── Motion variants ──────────────────────────────────────────────────────────

export const CONTENT_VARIANTS: Variants = {
	enter: (dir: number) => ({
		x: dir > 0 ? 48 : -48,
		opacity: 0
	}),
	center: {
		x: 0,
		opacity: 1,
		transition: {
			x: { type: 'spring', stiffness: 260, damping: 28 },
			opacity: { duration: 0.22 }
		}
	},
	exit: (dir: number) => ({
		x: dir > 0 ? -48 : 48,
		opacity: 0,
		transition: {
			x: { type: 'spring', stiffness: 260, damping: 28 },
			opacity: { duration: 0.18 }
		}
	})
} as const

// ─── Steps data ───────────────────────────────────────────────────────────────

const NAME_STEP: OnboardingStep = {
	title: 'What should we call you?',
	tagline: 'Your organization and first project are named after you.',
	fieldKey: 'name',
	inputType: 'text',
	placeholder: 'Jane Doe',
	autoComplete: 'name'
}

const STEPS: OnboardingStep[] = [
	{
		title: 'Tell us about yourself.',
		tagline: 'This helps us tailor the experience for you.',
		fieldKey: 'role',
		inputType: 'pills',
		options: [
			{ value: 'developer', label: 'Developer' },
			{ value: 'designer', label: 'Designer' },
			{ value: '3d_artist', label: '3D Artist' },
			{ value: 'marketer', label: 'Marketer' },
			{ value: 'other', label: 'Other' }
		]
	},
	{
		title: 'How are you planning to use Vectreal?',
		tagline: 'No wrong answers - just helps us prioritise what matters to you.',
		fieldKey: 'useCase',
		inputType: 'pills',
		options: [
			{ value: 'personal', label: 'Personal / Hobby' },
			{ value: 'small_business', label: 'Small Business' },
			{ value: 'agency_studio', label: 'Agency or Studio' },
			{ value: 'enterprise', label: 'Enterprise' }
		]
	},
	{
		title: 'What\u2019s your team or company name?',
		tagline: 'Optional \u2014 skip if you\u2019re flying solo.',
		fieldKey: 'companyName',
		inputType: 'text',
		placeholder: 'Acme Inc.',
		autoComplete: 'organization'
	},
	{
		title: 'How did you hear about us?',
		tagline: 'We appreciate you finding us.',
		fieldKey: 'referralSource',
		inputType: 'pills',
		options: [
			{ value: 'social_media', label: 'Social Media' },
			{ value: 'word_of_mouth', label: 'Word of Mouth' },
			{ value: 'search', label: 'Search' },
			{ value: 'ad', label: 'Ad' },
			{ value: 'developer_community', label: 'Dev Community' },
			{ value: 'other', label: 'Other' }
		]
	}
]

/** Asks for a name only where signing up left none. */
export const onboardingSteps = (hasName: boolean): readonly OnboardingStep[] =>
	hasName ? STEPS : [NAME_STEP, ...STEPS]
