/**
 * How the embed's hotspots appear, read from the iframe's own URL.
 *
 * A separate channel from `useInitialCommands`, and not for tidiness: those are
 * `ViewerCommand`s, executed once when the viewer reports ready. None of these
 * is a command. Suppressing the markers is not something the viewer does at a
 * moment, it is something it is - so expressing it as a command would mean the
 * markers drawing first and disappearing on the ready event.
 *
 * Every option here is for a host page that has taken part of the job over:
 * driving navigation from the hotspot descriptors in the handshake, or drawing
 * its own panel from `hotspot_activated`. Where two UIs would otherwise compete,
 * this is how the host says which one wins.
 */

export interface EmbedHotspotPresentation {
	/**
	 * Whether the viewer draws the markers at all.
	 *
	 * False leaves the hotspots resolved but undrawn, so `focus_hotspot` still
	 * flies a camera by id and the handshake still lists them. A host driving
	 * its own navigation needs exactly that: no markers on the model, and every
	 * hotspot still reachable.
	 */
	showMarkers: boolean
	/**
	 * Whether a marker opens a card of its own.
	 *
	 * False still activates: the camera flies and `hotspot_activated` fires, so
	 * a host drawing its own panel gets the event without the viewer drawing a
	 * second copy of the same text over the model.
	 */
	revealContent: boolean
	/** Overrides the marker fill. Undefined keeps the viewer's neutral default. */
	color: string | undefined
}

/**
 * A CSS colour a host may set the markers to.
 *
 * A hex literal only, and validated rather than passed through, because this
 * value lands in an inline `style` on the marker root. Accepting arbitrary CSS
 * there would let a URL parameter close the declaration and add its own -
 * `red; background: url(...)` - which is a query string writing style into the
 * page. Hex covers what a brand colour is and nothing else.
 */
const HEX_COLOR = /^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i

/**
 * `0` is off and anything else is on, matching `?autoRotate`.
 *
 * An absent parameter reads as on, which is also the default, so there is no
 * separate fallback to carry: both of these are drawn unless the host says
 * otherwise.
 */
const isOn = (value: null | string): boolean => value !== '0'

export function resolveEmbedHotspotPresentation(
	params: URLSearchParams
): EmbedHotspotPresentation {
	const color = params.get('hotspotColor')?.trim()

	return {
		showMarkers: isOn(params.get('hotspots')),
		revealContent: isOn(params.get('hotspotContent')),
		color: color && HEX_COLOR.test(color) ? color : undefined
	}
}

/**
 * Whether the viewer draws its camera switcher, from `?cameraControls`.
 *
 * For a host that moves between cameras itself, with its own buttons or a
 * scroll, through `activate_camera`: two controls for one camera would
 * compete. On by default, like the hotspot options; the scene's own
 * `camera.showControls` and its camera count still decide whether there is a
 * switcher to show at all.
 */
export function resolveEmbedCameraControls(params: URLSearchParams): boolean {
	return isOn(params.get('cameraControls'))
}

/**
 * Whether the viewer may show its first-time hint, from `?hint`. For a host
 * that explains the controls itself; the scene's own setting still decides
 * whether there is a hint to show.
 */
export function resolveEmbedInteractionHint(params: URLSearchParams): boolean {
	return isOn(params.get('hint'))
}

/** The furthest the picture may move: half the view, which puts its middle on the edge. */
const MAX_OFFSET_PERCENT = 50

/**
 * How far beside the middle the viewer draws the picture, from `?offsetX`, as
 * a share of the view's width: 0.125 for `offsetX=12.5`, negative to the left.
 *
 * For a host with something of its own over one side of the scene. Where the
 * product sits is then that page's layout, and the scene's cameras stay
 * centered for everywhere else it is shown. Anything that is not a number is
 * no offset.
 */
export function resolveEmbedPictureOffset(params: URLSearchParams): number {
	const percent = Number(params.get('offsetX')?.trim() || 0)
	if (!Number.isFinite(percent)) return 0
	return (
		Math.min(MAX_OFFSET_PERCENT, Math.max(-MAX_OFFSET_PERCENT, percent)) / 100
	)
}
