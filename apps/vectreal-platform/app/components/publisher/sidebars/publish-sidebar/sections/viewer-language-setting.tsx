import {
	ToggleGroup,
	ToggleGroupItem
} from '@shared/components/ui/toggle-group'
import { matchViewerLocale } from '@vctrl/core'

import { InfoTooltip } from '../../../../info-tooltip'

import type { SceneLocale, ScenePresentationSettings } from '@vctrl/core'

const LANGUAGES: { value: SceneLocale | 'browser'; label: string }[] = [
	{ value: 'browser', label: 'Browser' },
	{ value: 'en', label: 'English' },
	{ value: 'de', label: 'Deutsch' }
]

interface ViewerLanguageSettingProps {
	presentation: ScenePresentationSettings
	onChange: (
		update: (previous: ScenePresentationSettings) => ScenePresentationSettings
	) => void
}

/**
 * The language of the viewer's own words: the tap button, the first-time hint
 * and what screen readers hear.
 */
export const ViewerLanguageSetting = ({
	presentation,
	onChange
}: ViewerLanguageSettingProps) => (
	<div className="space-y-2">
		<div className="flex items-center gap-1.5">
			<span aria-hidden className="text-sm font-medium">
				Viewer language
			</span>
			<InfoTooltip
				label="About Viewer language"
				content="The viewer's own words. Browser follows each visitor's language."
				className="size-3.5"
			/>
		</div>
		<ToggleGroup
			type="single"
			aria-label="Viewer language"
			// A tag set through the API, such as `de-AT`, shows as its language.
			value={matchViewerLocale(presentation.locale) ?? 'browser'}
			onValueChange={(value) => {
				if (!value) return
				onChange(({ locale: _previous, ...rest }) =>
					value === 'browser' ? rest : { ...rest, locale: value as SceneLocale }
				)
			}}
		>
			{LANGUAGES.map(({ value, label }) => (
				<ToggleGroupItem key={value} value={value}>
					{label}
				</ToggleGroupItem>
			))}
		</ToggleGroup>
	</div>
)
