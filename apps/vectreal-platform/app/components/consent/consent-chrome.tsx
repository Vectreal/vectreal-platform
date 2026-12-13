import { ConsentBanner } from './consent-banner'
import { ConsentPreferencesDialog } from './consent-preferences-dialog'

/**
 * The consent UI a first-party page shows: the banner and the preferences
 * dialog. Its own module so the root can load it with `import()` only where
 * it renders; see `App` in `root.tsx`.
 */
export default function ConsentChrome() {
	return (
		<>
			<ConsentBanner />
			<ConsentPreferencesDialog />
		</>
	)
}
