import type { CameraNarrowScreens } from '../types'
import type { Box3, Vector3 } from 'three'

/**
 * Keeping a camera's framed subject in view on any viewport.
 *
 * A camera's `fov` is vertical, so the height it frames holds on any viewport
 * and the width follows the viewport's aspect. Shown narrower than it was
 * framed (a phone, a slim embed), the sides of the subject fell outside the
 * frame.
 *
 * The rule is contain, by dolly: on a narrower viewport the camera backs off
 * its target until the width it framed fits again, and on a wider one it stays
 * where it was stored. Backing off keeps the stored lens; widening the fov
 * instead would have turned a 60 degree desktop camera into a 120 degree one on
 * a phone held upright.
 *
 * A camera inside the model (an interior shot) is the exception: backing it off
 * put it through the car's rear window. It keeps its position and widens its
 * lens instead (`widenedFov`), up to a cap; past the cap the sides are cropped.
 *
 * Perspective cameras only: a stored camera is a `PerspectiveCameraProps`, and
 * an orthographic view has no distance to back off along.
 */

/**
 * The aspect a camera saved before `framingAspect` was recorded is taken to
 * have been framed at. 16:9 errs toward showing the whole subject: a camera
 * actually framed narrower is backed off a little more than it needs.
 */
export const LEGACY_FRAMING_ASPECT = 16 / 9

/**
 * The farthest a camera backs off, as a multiple of its stored distance. A very
 * tall, narrow embed would otherwise push the subject down to a speck.
 */
export const MAX_FRAMING_SCALE = 4

/**
 * The widest vertical lens a fit widens a camera to, in degrees, unless the
 * camera's own lens is wider. About a phone's ultrawide lens held upright;
 * past it a perspective render stretches the top and bottom of the view.
 */
export const MAX_WIDENED_FOV = 110

const DEG = Math.PI / 180

/**
 * The vertical lens that shows the width `fov` framed, `scale` times as wide
 * relative to the height (`framingScale`): `tan(fov' / 2) = scale * tan(fov / 2)`,
 * so the horizontal angle the author framed holds. Capped at
 * `max(fov, MAX_WIDENED_FOV)`; past the cap the sides are cropped, centered.
 */
export function widenedFov(fov: number, scale: number): number {
	if (scale <= 1) return fov
	const wide = (2 * Math.atan(scale * Math.tan((fov * DEG) / 2))) / DEG
	return Math.min(wide, Math.max(fov, MAX_WIDENED_FOV))
}

/**
 * Whether a stored camera stands inside the model, an interior shot: inside
 * its bounding box, no margin. One rule for every consumer: the viewer's
 * zoom guard leaves such a camera free to move, and the fit widens its lens
 * rather than backing it off.
 */
export function isInteriorPosition(position: Vector3, bounds: Box3): boolean {
	return !bounds.isEmpty() && bounds.containsPoint(position)
}

/**
 * Whether `value` can be a camera's `framingAspect`: a finite, positive
 * width-over-height ratio. Stored settings arrive as JSON from saved scenes and
 * host pages, so anything else is treated as absent.
 */
export const isFramingAspect = (value: unknown): value is number =>
	typeof value === 'number' && Number.isFinite(value) && value > 0

/** The aspect a camera was framed at, or the legacy one when it has none. */
export function resolveFramingAspect(value: unknown): number {
	return isFramingAspect(value) ? value : LEGACY_FRAMING_ASPECT
}

/**
 * How far a camera framed at `framingAspect` backs off its target on a viewport
 * of `viewportAspect`, as a multiple of its stored distance.
 *
 * A viewport with no area yet (a canvas measured before layout) has no aspect
 * to fit to, and keeps the stored distance.
 */
export function framingScale(
	framingAspect: number,
	viewportAspect: number
): number {
	if (!Number.isFinite(viewportAspect) || viewportAspect <= 0) return 1
	return Math.min(
		MAX_FRAMING_SCALE,
		Math.max(1, framingAspect / viewportAspect)
	)
}

/**
 * A pose's fit: the aspect it was framed at, and the scale its distance from
 * the target carries for the viewport.
 */
export interface ViewportFraming {
	aspect: number
	scale: number
	/**
	 * Set for a camera that widens its lens instead of backing off (an
	 * interior shot): the lens it stores, and the scale its lens carries for
	 * the viewport (`widenedFov`). Its distance `scale` stays 1.
	 */
	lens?: { fov: number; scale: number }
	/**
	 * Set for a pose shown as stored on any viewport (`narrowScreens: 'keep'`,
	 * or a camera that would widen but has no lens of its own): no refit moves
	 * it, and the sides crop on a narrower viewport.
	 */
	fixed?: boolean
	/**
	 * The camera's own `narrowScreens`, when that chose the fit rather than its
	 * place (`narrowScreensOf`): a view stored from it is stored as shown, and
	 * carries the choice (`storedPose`).
	 */
	chosen?: CameraNarrowScreens
}

/** The lens a fit with `lens` shows: its stored lens widened by its scale. */
export const fittedFov = (lens: { fov: number; scale: number }): number =>
	widenedFov(lens.fov, lens.scale)

/** Scales `position`'s distance from `target` by `factor`, in place. */
export function scaleOrbitOffset(
	position: Vector3,
	target: Vector3,
	factor: number
): Vector3 {
	return position.sub(target).multiplyScalar(factor).add(target)
}

/**
 * Refits a pose for a viewport of `viewportAspect`, in place: its distance from
 * `target` moves by the change in fit, and `framing.scale` records the new one.
 *
 * Relative to the fit already applied, so a visitor's own orbit and zoom carry
 * over, and successive refits compose to the same pose as one. Returns whether
 * the pose moved.
 */
export function refitToViewport(
	position: Vector3,
	target: Vector3,
	framing: ViewportFraming,
	viewportAspect: number
): boolean {
	const scale = framingScale(framing.aspect, viewportAspect)
	if (scale === framing.scale) return false
	scaleOrbitOffset(position, target, scale / framing.scale)
	framing.scale = scale
	return true
}

/** The distance limits a host set on the orbit controls, before any fit. */
export interface OrbitDistanceLimits {
	minDistance?: number
	maxDistance?: number
}

/**
 * The host's distance limits scaled with the fit.
 *
 * Orbit controls clamp the distance on every update, so a fit past a host's
 * `maxDistance` would be undone at once and the subject cropped again. Scaling
 * both limits by the same factor keeps the visitor's zoom range in proportion
 * to the framing: zooming in on a phone stops where it stops on a desktop,
 * relative to the subject. A flight passes the scales of both of its ends, so
 * neither end is clamped while it plays.
 */
export function scaleOrbitDistanceLimits(
	limits: OrbitDistanceLimits,
	lowScale: number,
	highScale = lowScale
): { minDistance: number; maxDistance: number } {
	return {
		minDistance: (limits.minDistance ?? 0) * lowScale,
		maxDistance: (limits.maxDistance ?? Infinity) * highScale
	}
}

/**
 * A pose as the refit moves it: a position and the target it orbits, and the
 * lens a widening fit sets (`ViewportFraming.lens`).
 */
export interface OrbitPose {
	position: Vector3
	target: Vector3
	fov?: number
}

/**
 * Refits `pose` for a viewport of `viewportAspect`, in place: by distance
 * (`refitToViewport`), or for a fit with a lens, by widening it. The lens is
 * the fit's only while it is the one the fit set: once something else set
 * another (the editor's own lens for a view moved off its camera), the fit
 * keeps its scale and leaves the lens alone. Returns whether the pose changed.
 */
function refitPose(
	pose: OrbitPose,
	framing: ViewportFraming,
	viewportAspect: number
): boolean {
	if (framing.fixed) return false
	const lens = framing.lens
	if (!lens) {
		return refitToViewport(pose.position, pose.target, framing, viewportAspect)
	}
	const scale = framingScale(framing.aspect, viewportAspect)
	if (scale === lens.scale) return false
	const owned = pose.fov === fittedFov(lens)
	lens.scale = scale
	if (!owned) return false
	pose.fov = fittedFov(lens)
	return true
}

/** A fit framed at `viewportAspect` itself, which no narrowing has moved yet. */
const framedAt = (viewportAspect: number): ViewportFraming => ({
	aspect: viewportAspect,
	scale: 1
})

/**
 * Which fit the view on screen carries, and the two ends of a flight in
 * progress: the bookkeeping a live camera needs to refit whatever it is
 * showing when the viewport changes shape.
 *
 * Framework-free, so the rules are tested here; the viewer's camera layer
 * calls it where it shows a pose, starts and lands a flight, and resizes.
 */
export class CameraFraming {
	/** The fit of the pose on screen, or of a flight's start while one plays. */
	view: ViewportFraming
	/** The fit of the flight's destination while one plays. */
	destination: ViewportFraming | null = null
	/** The live viewport's aspect, as last given. */
	private viewportAspect: number

	/**
	 * A view nothing has fitted yet (the live camera's own pose, or a bounds
	 * fit made for this viewport) counts as framed at the live aspect. Taking
	 * it as the legacy aspect instead read a pose-less opening view on a phone
	 * as unfitted by a factor of 3, and the first resize of any size, even the
	 * browser's address bar collapsing, applied the whole jump at once.
	 */
	constructor(viewportAspect: number) {
		this.viewportAspect = viewportAspect
		this.view = framedAt(viewportAspect)
	}

	/** Starts over: see the constructor. */
	reset(viewportAspect: number): void {
		this.viewportAspect = viewportAspect
		this.view = framedAt(viewportAspect)
		this.destination = null
	}

	/**
	 * A pose shown at once. `null` is a pose read off the live camera, which
	 * keeps the fit already in view: part-way through a flight it replaces,
	 * the blend at `progress`, as for `fly`.
	 */
	show(framing: ViewportFraming | null, progress: number | null = null): void {
		this.view = framing ?? this.blendAt(progress)
		this.destination = null
	}

	/**
	 * A flight from the live pose to one with `framing` (`null` keeps the fit in
	 * view, as for `show`).
	 *
	 * When it replaces a flight still playing, the live pose lies part-way
	 * between that flight's ends, so its fit is the blend at `progress`, the
	 * interrupted flight's eased progress (see `blendAt`). Keeping the
	 * interrupted flight's start fit instead dropped the destination's from the
	 * distance limits, and the new flight's first frames clamped inward.
	 */
	fly(framing: ViewportFraming | null, progress: number | null = null): void {
		const from = this.blendAt(progress)
		this.view = from
		// A copy when there is no fit of its own: the two ends must not share
		// one object (its lens included), or a refit would scale it once for
		// both.
		this.destination = framing ?? {
			...from,
			lens: from.lens && { ...from.lens }
		}
	}

	/** The flight reached its destination, which is now the view. */
	land(): void {
		if (!this.destination) return
		this.view = this.destination
		this.destination = null
	}

	/**
	 * Refits for a viewport of `viewportAspect`, in place: the view, or both
	 * ends of a flight when `flight` is given (`refitPose`). Returns whether
	 * anything moved.
	 */
	refit(
		viewportAspect: number,
		view: OrbitPose | null,
		flight: { from: OrbitPose; to: OrbitPose } | null = null
	): boolean {
		this.viewportAspect = viewportAspect
		// A fit taken on a viewport with no area (a canvas measured before
		// layout) had no aspect to be framed at: it takes this one, unmoved.
		// A fixed pose stays fixed, and a chosen fit stays chosen.
		const reframed = ({ fixed, chosen }: ViewportFraming) => ({
			...framedAt(viewportAspect),
			fixed,
			chosen
		})
		if (!isFramingAspect(this.view.aspect)) this.view = reframed(this.view)
		if (this.destination && !isFramingAspect(this.destination.aspect)) {
			this.destination = reframed(this.destination)
		}
		if (flight && this.destination) {
			const from = refitPose(flight.from, this.view, viewportAspect)
			const to = refitPose(flight.to, this.destination, viewportAspect)
			return from || to
		}
		return view ? refitPose(view, this.view, viewportAspect) : false
	}

	/**
	 * The pose on screen as a camera stores it: without the fit, and framed at
	 * the width the screen shows, `scale` times the live aspect. Shown again
	 * anywhere, it frames that width.
	 *
	 * Storing the fitted pose with the live aspect made a phone's backed-off
	 * view the camera's framing, and a desktop then showed the subject at a
	 * quarter of its size. Storing the camera's own aspect instead lost the
	 * width an author framed on a viewport wider than it, where the fit sits at
	 * scale 1, and narrower viewports then cropped it.
	 *
	 * A fit the camera's own `narrowScreens` chose (`chosen`) is stored as
	 * shown, framed at the live aspect. The view may go into a camera that
	 * chose differently (a new or hotspot camera, Move camera to this view),
	 * and at the aspect it was saved on every choice shows it exactly, so
	 * where it goes does not matter. Stored by the chosen fit instead, it came
	 * back moved or widened in any camera that chose otherwise. The cost: a
	 * view saved on a viewport narrower than the camera was framed for is
	 * framed for that viewport from then on.
	 *
	 * Otherwise, with `bounds`, the pose is stored the way `resolveCameraPose`
	 * will show it again, decided by the same test (`isInteriorPosition`) on
	 * the stored position. Inside the model nothing comes off the distance: a widened lens
	 * the fit still owns (see `refitPose`) is stored as the camera's own lens,
	 * framed at the width the widened one shows, and any other lens as shown,
	 * framed at the live aspect. Outside, the distance fit comes off; where that
	 * would land the stored position inside the model (which shows it again
	 * without backing off), the pose is stored as shown instead.
	 *
	 * `progress` is the eased progress of a flight in progress, whose pose sits
	 * between its two ends' fits.
	 */
	storedPose(
		position: Vector3,
		target: Vector3,
		fov: number,
		viewportAspect: number,
		progress: number | null = null,
		bounds?: Box3
	): {
		position: Vector3
		fov: number
		framingAspect: number
		insideModel: boolean
		narrowScreens?: CameraNarrowScreens
	} {
		const { scale, lens, chosen } = this.blendAt(progress)
		const asShown = {
			position: position.clone(),
			fov,
			framingAspect: viewportAspect,
			insideModel: true
		}
		if (chosen) return { ...asShown, narrowScreens: chosen }
		if (bounds && isInteriorPosition(position, bounds)) {
			if (!lens || fov !== fittedFov(lens)) return asShown
			return {
				...asShown,
				fov: lens.fov,
				framingAspect:
					(viewportAspect * Math.tan((fov * DEG) / 2)) /
					Math.tan((lens.fov * DEG) / 2)
			}
		}
		const stored = scaleOrbitOffset(position.clone(), target, 1 / scale)
		if (bounds && isInteriorPosition(stored, bounds)) return asShown
		return {
			position: stored,
			fov,
			framingAspect: scale * viewportAspect,
			insideModel: false
		}
	}

	/**
	 * The fit of the live pose: the view's, or part-way through a flight at
	 * `progress`, the two ends' scales blended linearly, framed at the width
	 * that shows on the live viewport.
	 *
	 * The aspect follows from the scale, so `framingScale(aspect, live)` gives
	 * the scale back and the next refit starts from the pose as it is. Blending
	 * the two ends' aspects as well disagreed with the scale whenever an end
	 * was clamped (a camera framed narrower than the viewport sits at 1), and a
	 * resize of half a percent then moved the camera by a fifth. At a scale of
	 * 1 both ends are unfitted, so any aspect up to the live one is consistent,
	 * and the blend of theirs keeps the cameras' own.
	 *
	 * Linear, because no flight puts the camera farther out than that: a
	 * straight flight lerps the position, whose offset from the target is then
	 * no longer than the lerp of the two ends' offsets, and a smart flight lerps
	 * the radius geometrically, which is shorter still. A geometric blend sat
	 * below a straight flight's distance, and the scaled `maxDistance` clamped
	 * the camera inward when the flight was interrupted.
	 */
	private blendAt(progress: number | null): ViewportFraming {
		if (!this.destination || progress === null) return this.view
		// The destination's choice, which the flight is on its way to: the one
		// the view carries once it lands, so a capture part-way carries the same.
		const chosen = this.destination.chosen
		const t = Math.min(1, Math.max(0, progress))
		const blend = (from: number, to: number) => from + (to - from) * t
		const scale = blend(this.view.scale, this.destination.scale)
		// Part-way through a flight the lens is the flight's, not a fit's. An
		// end that widened, or that is fixed, carries no distance fit, so its
		// distance counts as framed at the live aspect: its own aspect would
		// read as unfitted, and the next refit would back the camera off.
		const distanceAspect = (end: ViewportFraming) =>
			end.lens || end.fixed ? this.viewportAspect : end.aspect
		return {
			aspect:
				scale > 1 && isFramingAspect(this.viewportAspect)
					? scale * this.viewportAspect
					: blend(distanceAspect(this.view), distanceAspect(this.destination)),
			scale,
			// An interrupted flight's blend becomes the view. A pose both ends
			// hold fixed stays fixed, and with the destination's fit chosen a
			// view saved from it is stored as shown, carrying that choice.
			...(this.view.fixed && this.destination.fixed && { fixed: true }),
			...(chosen && { chosen })
		}
	}

	/** The host's limits scaled for the view, or spanning both ends of a flight. */
	distanceLimits(limits: OrbitDistanceLimits): {
		minDistance: number
		maxDistance: number
	} {
		const from = this.view.scale
		const to = this.destination?.scale ?? from
		return scaleOrbitDistanceLimits(
			limits,
			Math.min(from, to),
			Math.max(from, to)
		)
	}
}
