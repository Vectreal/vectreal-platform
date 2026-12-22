import type { VisitorControl } from '../../types/publisher-config'

interface VisitorControlEntry {
	label: string
	/** Where it sits on the canvas, and when, in a few words. */
	where: string
	/** The tool its switch also lives in, by name, beside the thing it belongs to. */
	home?: string
	/**
	 * Classes for the stage that outline this control on the canvas, by the
	 * class the viewer gives its root. Spelled out per control so Tailwind
	 * finds every one.
	 */
	outline: string
}

/**
 * Every control the published viewer draws for visitors, in the order What
 * visitors see lists them. Each is one stored setting; this owns how the
 * Publisher names, places and outlines them, not whether they show.
 */
export const VISITOR_CONTROLS: Record<VisitorControl, VisitorControlEntry> = {
	info: {
		label: 'Info button',
		where: "Bottom left. Opens the scene's name and description.",
		outline:
			'[&_.vctrl-viewer-info-popover-trigger]:outline-2 [&_.vctrl-viewer-info-popover-trigger]:outline-offset-2 [&_.vctrl-viewer-info-popover-trigger]:outline-orange'
	},
	hints: {
		label: 'Hints',
		where:
			'A line on the lower edge once the scene is ready, until the visitor first moves it.',
		outline:
			'[&_.vctrl-viewer-interaction-hint]:outline-2 [&_.vctrl-viewer-interaction-hint]:outline-offset-4 [&_.vctrl-viewer-interaction-hint]:outline-orange'
	},
	fullscreen: {
		label: 'Full screen',
		where: "Bottom right, where the visitor's browser allows it.",
		outline:
			'[&_.vctrl-viewer-fullscreen-control]:outline-2 [&_.vctrl-viewer-fullscreen-control]:outline-offset-2 [&_.vctrl-viewer-fullscreen-control]:outline-orange'
	},
	view: {
		label: 'Zoom and turn buttons',
		where:
			"Right edge, above full screen. Lets visitors who can't drag or pinch zoom, turn the view and reset it, one press at a time.",
		outline:
			'[&_.vctrl-viewer-view-controls]:outline-2 [&_.vctrl-viewer-view-controls]:outline-offset-2 [&_.vctrl-viewer-view-controls]:outline-orange'
	},
	variants: {
		label: 'Variant picker',
		where:
			'Bottom center, above the camera switcher, for a model with two or more variants.',
		home: 'Variants',
		// The row spans the stage; its one child is the picker itself.
		outline:
			'[&_.vctrl-viewer-material-variants>*]:outline-2 [&_.vctrl-viewer-material-variants>*]:outline-offset-2 [&_.vctrl-viewer-material-variants>*]:outline-orange'
	},
	switcher: {
		label: 'Camera switcher',
		where: 'Bottom center, with two or more cameras.',
		home: 'Camera',
		outline:
			'[&_.vctrl-viewer-camera-controls]:outline-2 [&_.vctrl-viewer-camera-controls]:outline-offset-2 [&_.vctrl-viewer-camera-controls]:outline-orange'
	},
	playback: {
		label: 'Playback',
		where: 'Bottom right, for a scene with animation.',
		home: 'Animation',
		outline:
			'[&_.vctrl-viewer-animation-controls]:outline-2 [&_.vctrl-viewer-animation-controls]:outline-offset-2 [&_.vctrl-viewer-animation-controls]:outline-orange'
	},
	back: {
		label: 'Back to scene view',
		where: 'Top center, after a hotspot flies the camera.',
		home: 'Hotspots',
		outline:
			'[&_.vctrl-viewer-scene-view-return]:outline-2 [&_.vctrl-viewer-scene-view-return]:outline-offset-2 [&_.vctrl-viewer-scene-view-return]:outline-orange'
	}
}

export const VISITOR_CONTROL_ORDER = Object.keys(
	VISITOR_CONTROLS
) as VisitorControl[]
