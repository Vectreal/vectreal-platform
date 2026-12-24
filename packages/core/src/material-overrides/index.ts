export {
	applyMaterialOverrides,
	matchMaterialOverrides,
	materialOverrideFits,
	resolveMaterialOverrides,
	type MaterialMatchOptions,
	type MaterialOverrideMatch
} from './material-overrides'
export {
	MATERIAL_EXTRAS_KEY,
	materialShadows,
	type VectrealMaterialExtras
} from './material-extras'
export {
	describeMaterials,
	materialFingerprint,
	type MaterialDescription,
	type MaterialTextures
} from './material-description'
export { describeGlbMaterials } from './material-glb-description'
export {
	describeGlbMaterialVariants,
	type GlbMaterialVariants
} from './material-glb-variants'
export {
	describeDocumentTextures,
	describeGlbTextures,
	type MaterialTextureInfo,
	type SlotTexture,
	type TextureSlot
} from './material-texture-info'
export { readGlbImage } from './material-glb-image'
