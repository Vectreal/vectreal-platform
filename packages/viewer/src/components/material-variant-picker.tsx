import { useLayoutEffect, useMemo, useRef, useState } from 'react'

import { formatMessage } from '../locales/en'
import ChoiceStepper from './choice-stepper'
import { CHROME_BUTTON } from './chrome-classes'
import { cn, withHostClasses } from './class-names'
import { useViewerMessages } from './viewer-messages'

export interface MaterialVariantPickerProps {
	/** The model's material variants, by name, in the file's order. */
	variants: readonly string[]
	/** The variant on show, or null while the model shows its own materials. */
	shown: null | string
	/**
	 * Each variant's swatch by name, as an image URL. Given, every segment
	 * leads with a round swatch, a neutral spot where a variant has none yet,
	 * so nothing moves when one arrives. Absent, the names stand alone.
	 */
	swatches?: Readonly<Record<string, string>>
	onSelect: (variant: string) => void
	className?: string
}

/** Past this many, a track stops being one glance: the stepper takes over. */
const TRACK_LIMIT = 3

/**
 * The stepper's id for the model's own materials. Never a variant's: a
 * variant without a name cannot be chosen, so none is listed.
 */
const OWN_MATERIALS = ''

const classes = {
	row: 'vctrl-viewer-material-variants vv:pointer-events-none vv:flex vv:w-full vv:min-w-0 vv:justify-center',
	// Enters a step after the camera switcher (`.vctrl-viewer-enter` in styles.css).
	track:
		'vctrl-viewer-enter vv:[--vctrl-enter-delay:120ms] shell-panel vv:text-foreground vv:pointer-events-auto vv:flex vv:w-max vv:items-center vv:gap-0.5 vv:p-1',
	segment: cn(
		CHROME_BUTTON,
		'vv:h-7 vv:whitespace-nowrap vv:rounded-full vv:px-3 vv:text-xs vv:leading-none vv:font-medium',
		/*
		  On is the foreground fill with the label inverted, as the shared
		  ToggleGroup's segment. Stated for hover and press too: the chrome
		  button's own tints match the same element and would wash it out.
		*/
		'vv:data-[state=on]:bg-foreground vv:data-[state=on]:text-background vv:data-[state=on]:hover:bg-foreground vv:data-[state=on]:hover:text-background vv:data-[state=on]:active:bg-foreground'
	),
	// The swatch leads inside the segment, which stays the target.
	withSwatch: 'vv:inline-flex vv:items-center vv:gap-1.5 vv:pl-1.5',
	/*
	  A ring in the background color keeps a swatch apart from the chosen
	  segment's foreground fill, which it sits on.
	*/
	swatch:
		'vv:bg-foreground/15 vv:ring-background vv:size-4 vv:shrink-0 vv:rounded-full vv:bg-cover vv:bg-center vv:ring-1',
	stepper: 'vv:pointer-events-auto vv:max-w-full vv:[--vctrl-enter-delay:120ms]'
} as const

const Swatch = ({ src }: { src?: string }) => (
	<span
		aria-hidden="true"
		className={classes.swatch}
		style={src ? { backgroundImage: `url("${src}")` } : undefined}
	/>
)

/** Whether the track can show: few enough variants, and room for every name. */
export function fitsTrack(
	count: number,
	trackWidth: null | number,
	room: null | number
): boolean {
	if (count > TRACK_LIMIT) return false
	// Not measured (no layout yet, or no ResizeObserver): the count decides.
	return trackWidth === null || room === null || trackWidth <= room
}

/**
 * The viewer's material variant picker: one track with a segment per variant
 * and the chosen one filled, the shape of the shared `ToggleGroup`.
 *
 * Variants that do not fit a track (more than three, or names wider than the
 * row) show in the camera switcher's `ChoiceStepper` instead. A name is never
 * cut short in a segment. The row measures itself, so a phone embed steps
 * where a desktop one shows the track.
 *
 * Presentational, like `CameraControls`: the viewer draws it from its own
 * variant state, and a host can draw it from `material_variant_changed` and
 * `set_material_variant`. It fills the width it is given and measures that,
 * so a host places it in a box of definite width, as the viewer's
 * bottom-center column is.
 */
const MaterialVariantPicker = ({
	variants,
	shown,
	swatches,
	onSelect,
	className
}: MaterialVariantPickerProps) => {
	const messages = useViewerMessages()
	const rowRef = useRef<HTMLDivElement>(null)
	const trackRef = useRef<HTMLDivElement>(null)
	const [room, setRoom] = useState<null | number>(null)
	const key = variants.join('\u0000')
	const [measured, setMeasured] = useState<{ key: string; width: number }>()
	const trackWidth = measured?.key === key ? measured.width : null
	const showsTrack = fitsTrack(variants.length, trackWidth, room)

	/*
	  Measured before the frame that would show the track too wide, and again
	  whenever the row or the track resizes: a font arriving late widens the
	  names. A viewer laid out hidden measures zero, which is no measurement.
	*/
	useLayoutEffect(() => {
		const row = rowRef.current
		const track = trackRef.current
		const measure = () => {
			setRoom(row?.clientWidth || null)
			const width = track?.scrollWidth
			if (width) {
				setMeasured((last) =>
					last?.key === key && last.width === width ? last : { key, width }
				)
			}
		}
		measure()
		if (typeof ResizeObserver === 'undefined') return
		const observer = new ResizeObserver(measure)
		if (row) observer.observe(row)
		if (track) observer.observe(track)
		return () => observer.disconnect()
	}, [key, showsTrack])

	const options = useMemo(
		() =>
			variants.map((name) => ({
				id: name,
				name,
				lead: swatches && <Swatch src={swatches[name]} />
			})),
		[variants, swatches]
	)
	const labels = useMemo(
		() => ({
			group: messages.materialVariants,
			previous: messages.previousMaterialVariant,
			next: messages.nextMaterialVariant,
			choose: (name: string) =>
				formatMessage(messages.chooseMaterialVariant, { name })
		}),
		[messages]
	)

	// Arrows move between segments, as the shared ToggleGroup's do.
	const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
		const step =
			event.key === 'ArrowRight' || event.key === 'ArrowDown'
				? 1
				: event.key === 'ArrowLeft' || event.key === 'ArrowUp'
					? -1
					: 0
		if (!step) return
		event.preventDefault()
		const segments = [...(trackRef.current?.querySelectorAll('button') ?? [])]
		const at = segments.indexOf(document.activeElement as HTMLButtonElement)
		segments[(at + step + segments.length) % segments.length]?.focus()
	}

	const focusable = shown !== null && variants.includes(shown) ? shown : null
	return (
		<div ref={rowRef} className={classes.row}>
			{showsTrack ? (
				<div
					ref={trackRef}
					// As the shared ToggleGroup: a group of radios the arrows move between.
					role="group"
					aria-label={messages.materialVariants}
					className={withHostClasses(classes.track, className)}
					onKeyDown={handleKeyDown}
				>
					{variants.map((name, index) => {
						const on = name === shown
						return (
							<button
								key={name}
								type="button"
								role="radio"
								aria-checked={on}
								data-state={on ? 'on' : 'off'}
								tabIndex={
									(focusable === null ? index === 0 : name === focusable)
										? 0
										: -1
								}
								className={cn(classes.segment, swatches && classes.withSwatch)}
								onClick={() => onSelect(name)}
							>
								{swatches && <Swatch src={swatches[name]} />}
								{name}
							</button>
						)
					})}
				</div>
			) : (
				<ChoiceStepper
					options={options}
					activeId={shown ?? OWN_MATERIALS}
					onSelect={onSelect}
					offListLabel={messages.ownMaterials}
					labels={labels}
					rootClassName="vctrl-viewer-material-variant-stepper"
					className={withHostClasses(classes.stepper, className)}
				/>
			)}
		</div>
	)
}

export default MaterialVariantPicker
