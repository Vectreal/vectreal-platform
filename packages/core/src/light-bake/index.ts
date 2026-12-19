export {
	bakeLightsIntoDocument,
	planBakeUvsFor,
	planLightBake,
	writeLightmaps,
	type LightBakeReport,
	type LightmapImage
} from './bake-into-document'
export {
	bakeLights,
	DEFAULT_LIGHT_BAKE_OPTIONS,
	lightmapScale,
	type BakedLightmap,
	type LightBakeOptions
} from './bake-lights'
export { Lightmap, VectrealLightmap } from './extension'
export {
	finishInputSignature,
	rewriteFinishMaterials,
	type FinishBakes
} from './finish-input'
export { IO_EXTENSIONS } from '../io-extensions'
