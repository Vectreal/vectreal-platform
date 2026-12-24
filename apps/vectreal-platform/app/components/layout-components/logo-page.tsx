import { VectrealLogoAnimated } from '@shared/components/assets/icons/vectreal-logo-animated'

import type { ReactNode } from 'react'

/** A page with one question to answer: the logo, one card, no navigation. */
export const LogoPage = ({ children }: { children: ReactNode }) => (
	<main className="flex min-h-dvh items-center justify-center px-4 py-16">
		<div className="flex w-full max-w-md flex-col gap-8">
			<VectrealLogoAnimated className="h-8 w-auto self-start" />
			{children}
		</div>
	</main>
)
