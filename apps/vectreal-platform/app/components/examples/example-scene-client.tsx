import { useGLTF } from '@react-three/drei'
import {
	copyMaterialVariants,
	registerMaterialVariants
} from '@vctrl/core/model-loader'
import { VectrealViewer } from '@vctrl/viewer'
import { useMemo } from 'react'
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js'

import { withSceneSettingsDefaults } from '../../constants/viewer-defaults'
import { useAppColorScheme } from '../../hooks/use-app-color-scheme'
import { shouldShowMaterialVariantPicker } from '../../lib/domain/scene/scene-presentation'
import { sceneViewerProps } from '../../lib/domain/scene/scene-viewer-props'

import type { ExampleScene } from '../../lib/samples/example-scenes'
import type { GLTFLoader as ThreeGLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'

/**
 * The example rendered by the real viewer, with its settings resolved the way
 * the publisher resolves them (`withSceneSettingsDefaults`), so the scene on the
 * page is the scene that opens there.
 *
 * Its own chunk: three.js and the viewer load only for a reader who asked.
 *
 * Of the visitor chrome in `presentation`, an example honors only its material
 * variants: the one it opens on and whether the reader may switch.
 */
export default function ExampleSceneClient({
	example,
	zoom = true,
	variant
}: {
	example: ExampleScene
	/** Off where the page scrolls past the scene, whatever the example's controls say. */
	zoom?: boolean
	/** The variant the page's own control chose; the viewer's picker then stays out. */
	variant?: string
}) {
	// Draco-compressed, decoded by the copy the app serves rather than a CDN's,
	// with the file's material variants read as every other load reads them.
	const { scene } = useGLTF(
		example.model.url,
		'/draco/',
		undefined,
		// drei hands over three-stdlib's port of three's GLTFLoader: the same
		// plugin API, typed apart.
		(loader) => registerMaterialVariants(loader as unknown as ThreeGLTFLoader)
	)
	/*
	  A copy per viewer. `useGLTF` caches by URL, so every example of one model
	  receives the same scene, and an object can only have one parent: the
	  second viewer on a page took the model out of the first, which went blank.
	  `SkeletonUtils.clone` rather than `Object3D.clone`, which leaves a skinned
	  mesh bound to the original's bones. A clone has no variants of its own,
	  so it is given the loaded scene's.
	*/
	const model = useMemo(() => {
		const copy = clone(scene)
		copyMaterialVariants(scene, copy)
		return copy
	}, [scene])
	const settings = withSceneSettingsDefaults(example.settings)
	// The article's scheme, not the visitor's system one, so the camera
	// switcher matches the page it sits in.
	const theme = useAppColorScheme()

	return (
		<VectrealViewer
			className="h-full w-full"
			theme={theme}
			model={model}
			{...sceneViewerProps(settings)}
			// After the spread: the page's say over the wheel wins over the scene's.
			{...(!zoom && {
				controlsOptions: { ...settings.controls, enableZoom: false }
			})}
			materialVariant={variant ?? settings.presentation?.materialVariant}
			showMaterialVariantPicker={
				variant === undefined &&
				shouldShowMaterialVariantPicker(settings.presentation)
			}
		/>
	)
}
