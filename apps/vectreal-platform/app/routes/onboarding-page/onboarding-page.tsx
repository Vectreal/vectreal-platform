import { VectrealLogoAnimated } from '@shared/components/assets/icons/vectreal-logo-animated'
import { Button } from '@shared/components/ui/button'
import { Input } from '@shared/components/ui/input'
import { cn } from '@shared/utils'
import { AnimatePresence, motion, MotionConfig } from 'framer-motion'
import { ArrowLeft, ArrowRight, LayoutDashboard } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import {
	data,
	Link,
	redirect,
	useFetcher,
	type MetaFunction
} from 'react-router'
import { useAuthenticityToken } from 'remix-utils/csrf/react'

import { PostHogIdentify } from '../../components/consent/posthog-identify'
import { AuthErrorBoundary } from '../../components/errors'
import { clearReferralAttribution } from '../../lib/domain/analytics/referral-attribution'
import { loadAuthenticatedUser } from '../../lib/domain/auth/auth-loader.server'
import { getSafeNextPath } from '../../lib/domain/auth/auth-redirect.server'
import { personalName } from '../../lib/domain/user/given-names'
import { saveOnboarding } from '../../lib/domain/user/user-repository.server'
import { ensureSameOriginMutation } from '../../lib/http/csrf.server'
import { usePostHog } from '../../lib/posthog/posthog-react'
import { buildMeta } from '../../lib/seo'
import { Route } from './+types/onboarding-page'
import {
	type OnboardingProfile,
	type OnboardingProfileKey,
	CONTENT_VARIANTS,
	onboardingSteps
} from './onboarding-steps'
import { WelcomeVisual } from './onboarding-visuals'

export { AuthErrorBoundary as ErrorBoundary }

export const meta: MetaFunction = () =>
	buildMeta(
		[
			{ title: 'Get Started - Vectreal' },
			{ property: 'og:title', content: 'Get Started - Vectreal' }
		],
		undefined,
		{ private: true }
	)

// ─── Loader ───────────────────────────────────────────────────────────────────

export async function loader({ request }: Route.LoaderArgs) {
	const { user, userWithDefaults } = await loadAuthenticatedUser(request)
	return data({ user, name: personalName(userWithDefaults.user.name) })
}

// ─── Action ───────────────────────────────────────────────────────────────────

export async function action({ request }: Route.ActionArgs) {
	const { userWithDefaults } = await loadAuthenticatedUser(request)
	const originCheck = ensureSameOriginMutation(request)
	if (originCheck) return originCheck
	const formData = await request.formData()

	const toNullable = (v: FormDataEntryValue | null): string | null => {
		if (!v || typeof v !== 'string' || v.trim() === '') return null
		return v.trim()
	}

	// Respect a deep-link destination threaded through from the OAuth callback.
	const next = getSafeNextPath(new URL(request.url).searchParams.get('next'))

	const answers = {
		name: toNullable(formData.get('name')),
		role: toNullable(formData.get('role')),
		useCase: toNullable(formData.get('useCase')),
		companyName: toNullable(formData.get('companyName')),
		referralSource: toNullable(formData.get('referralSource'))
	}
	await saveOnboarding(userWithDefaults.user.id, answers, {
		isInvited: next.startsWith('/invite/')
	})

	return redirect(next)
}

// ─── PillGroup ────────────────────────────────────────────────────────────────

const PillGroup = ({
	options,
	value,
	onChange
}: {
	options: ReadonlyArray<{ value: string; label: string }>
	value: string | null
	onChange: (v: string) => void
}) => (
	<div className="flex flex-wrap gap-2">
		{options.map((opt) => {
			const active = value === opt.value
			return (
				<button
					key={opt.value}
					type="button"
					aria-pressed={active}
					onClick={() => onChange(active ? '' : opt.value)}
					className={cn(
						'rounded-full border px-4 py-1.5 text-sm font-medium transition-all duration-150',
						active
							? 'text-orange border-[rgb(var(--orange-rgb)/0.6)] bg-[rgb(var(--orange-rgb)/0.12)]'
							: 'ds-field text-muted-foreground hover:text-foreground border-transparent'
					)}
				>
					{opt.label}
				</button>
			)
		})}
	</div>
)

// ─── StepDot ──────────────────────────────────────────────────────────────────

const StepDot = ({
	index,
	active,
	completed,
	onClick,
	label
}: {
	index: number
	active: boolean
	completed: boolean
	onClick: () => void
	label: string
}) => (
	<button
		onClick={onClick}
		aria-label={label}
		aria-current={active ? 'step' : undefined}
		className="flex items-center justify-center p-1.5"
	>
		<motion.div
			className="rounded-full"
			animate={{
				width: active ? 28 : 8,
				height: 8,
				backgroundColor: active
					? 'var(--orange)'
					: completed
						? 'rgb(var(--orange-rgb) / 0.55)'
						: 'var(--primary)'
			}}
			transition={{ type: 'spring', stiffness: 500, damping: 35 }}
		/>
		<span className="sr-only">{`Step ${index + 1}: ${label}`}</span>
	</button>
)

// ─── Page ─────────────────────────────────────────────────────────────────────

const OnboardingPage = ({ loaderData }: Route.ComponentProps) => {
	const posthog = usePostHog()
	const track = (event: string, props?: Record<string, unknown>) =>
		posthog?.capture(event, props)

	const [currentStep, setCurrentStep] = useState(0)
	const [direction, setDirection] = useState(1)
	const [completedSteps, setCompletedSteps] = useState<Set<number>>(new Set())
	const [profile, setProfile] = useState<OnboardingProfile>({
		name: null,
		role: null,
		useCase: null,
		companyName: null,
		referralSource: null
	})

	const fetcher = useFetcher()
	const csrfToken = useAuthenticityToken()
	const textInputRef = useRef<HTMLInputElement>(null)
	const isSubmitting = fetcher.state !== 'idle'

	const { user, name } = loaderData
	// Fixed for the visit: the answer must not take its own question away.
	const [steps] = useState(() => onboardingSteps(name !== null))
	const userName = personalName(profile.name) ?? name

	const step = steps[currentStep]
	const isFirst = currentStep === 0
	const isLast = currentStep === steps.length - 1

	// Clear referral attribution on mount — user has now signed up and passed through the attribution pipeline
	useEffect(() => {
		clearReferralAttribution()
	}, [])

	// Fire onboarding_step_viewed whenever the current step changes (and on mount for the first step)
	useEffect(() => {
		posthog?.capture('onboarding_step_viewed', {
			step_index: currentStep,
			step_id: step.fieldKey
		})
	}, [currentStep, step.fieldKey, posthog])

	const setField = (key: OnboardingProfileKey, value: string) => {
		setProfile((prev) => ({ ...prev, [key]: value || null }))
	}

	const submitProfile = (
		partial?: Partial<OnboardingProfile>,
		skipped?: boolean
	) => {
		const payload = partial ? { ...profile, ...partial } : profile
		if (skipped) {
			track('onboarding_skipped', { at_step: currentStep })
		}
		const fd = new FormData()
		fd.set('csrf', csrfToken)
		for (const [k, v] of Object.entries(payload)) {
			fd.set(k, v ?? '')
		}
		fetcher.submit(fd, { method: 'post' })
	}

	const navigateTo = (index: number) => {
		setDirection(index > currentStep ? 1 : -1)
		setCompletedSteps((prev) => new Set(prev).add(currentStep))
		setCurrentStep(index)
	}

	const handleContinue = () => {
		if (isLast) {
			track('onboarding_completed', {
				role: profile.role || undefined,
				use_case: profile.useCase || undefined,
				has_company: Boolean(profile.companyName),
				referral_source: profile.referralSource || undefined
			})
			submitProfile()
		} else {
			navigateTo(currentStep + 1)
		}
	}

	return (
		<MotionConfig reducedMotion="user">
			{user?.id && (
				<PostHogIdentify
					userId={user.id}
					name={user.user_metadata?.full_name}
				/>
			)}
			<div className="bg-background flex h-dvh w-full overflow-hidden">
				{/* ── Left panel: animated visual ────────────────────────────── */}
				<div className="relative hidden flex-3 overflow-hidden md:flex">
					<WelcomeVisual />
				</div>

				{/* ── Right panel: content + nav ──────────────────────────────── */}
				<div className="bg-background flex w-full flex-col md:flex-2">
					{/* Header */}
					<header className="flex shrink-0 items-center justify-between px-10 pt-8 pb-6">
						<Link to="/" aria-label="Home">
							<VectrealLogoAnimated
								className="text-muted-foreground h-5"
								colored
							/>
						</Link>
						<Button
							variant="ghost"
							size="sm"
							disabled={isSubmitting}
							onClick={() => submitProfile(undefined, true)}
							className="text-muted-foreground hover:text-foreground h-8 text-xs"
						>
							Skip
						</Button>
					</header>

					{/* Mobile visual band */}
					<div className="ds-raised mx-10 mb-6 h-48 shrink-0 overflow-hidden rounded-2xl md:hidden">
						<WelcomeVisual />
					</div>

					{/* Animated content */}
					<div className="relative flex flex-1 overflow-hidden">
						<AnimatePresence mode="wait" custom={direction} initial={false}>
							<motion.div
								key={step.fieldKey}
								custom={direction}
								variants={CONTENT_VARIANTS}
								initial="enter"
								animate="center"
								exit="exit"
								className="absolute inset-0 flex flex-col justify-center px-10 pb-8"
							>
								{/* Step counter */}
								<p className="text-muted-foreground mb-4 text-[10px] font-semibold tracking-[0.2em] uppercase">
									{String(currentStep + 1).padStart(2, '0')} /{' '}
									{String(steps.length).padStart(2, '0')}
								</p>

								{/* Title */}
								<h1 className="mb-3 text-5xl leading-snug font-medium">
									{step.fieldKey === 'role' && userName
										? `Hey ${userName}, welcome.`
										: step.title}
								</h1>

								{/* Tagline */}
								<p className="text-muted-foreground mb-8 text-sm leading-relaxed">
									{step.tagline}
								</p>

								{/* Step input */}
								{step.inputType === 'pills' ? (
									<PillGroup
										options={step.options}
										value={profile[step.fieldKey]}
										onChange={(v) => setField(step.fieldKey, v)}
									/>
								) : (
									<Input
										ref={textInputRef}
										placeholder={step.placeholder}
										value={profile[step.fieldKey] ?? ''}
										onChange={(e) => setField(step.fieldKey, e.target.value)}
										aria-label={step.title}
										className="max-w-xs"
										autoComplete={step.autoComplete}
									/>
								)}
							</motion.div>
						</AnimatePresence>
					</div>

					{/* Navigation footer */}
					<div className="shrink-0 px-10 pt-4 pb-8">
						{/* Step dots */}
						<div className="mb-5 flex items-center justify-center">
							{steps.map((s, i) => (
								<StepDot
									key={s.fieldKey}
									index={i}
									active={i === currentStep}
									completed={completedSteps.has(i)}
									onClick={() => navigateTo(i)}
									label={s.title}
								/>
							))}
						</div>

						{/* Back / Continue */}
						<div className="flex items-center justify-between gap-3">
							<Button
								variant="ghost"
								size="sm"
								onClick={() => navigateTo(currentStep - 1)}
								className={cn(
									'min-w-[80px] transition-opacity duration-200',
									isFirst ? 'pointer-events-none opacity-0' : 'opacity-100'
								)}
								tabIndex={isFirst ? -1 : 0}
								aria-hidden={isFirst}
							>
								<ArrowLeft className="mr-1.5 h-3.5 w-3.5" />
								Back
							</Button>

							<Button
								size="sm"
								onClick={handleContinue}
								disabled={isSubmitting}
								className="min-w-[130px] font-semibold"
								style={isLast ? { background: 'var(--orange)' } : undefined}
							>
								{isLast ? (
									<>
										<LayoutDashboard className="h-3.5 w-3.5" />
										{isSubmitting ? 'Saving…' : 'Go to Dashboard'}
									</>
								) : (
									<>
										Continue
										<ArrowRight className="ml-1.5 h-3.5 w-3.5" />
									</>
								)}
							</Button>
						</div>
					</div>
				</div>
			</div>
		</MotionConfig>
	)
}

export default OnboardingPage
