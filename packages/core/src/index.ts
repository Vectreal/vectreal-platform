/* vectreal-core | @vctrl/core
Copyright (C) 2024 Moritz Becker

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as published by
the Free Software Foundation, either version 3 of the License, or
(at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <http://www.gnu.org/licenses/>. */

// Export all base types first (single source of truth)
export * from './types'

// The accepted-format set. Pure data with no imports; see the module header.
export * from './model-formats'

// The viewer's languages. Pure data and one Intl call; see the module.
export * from './viewer-locale'

// Export all core services
export * from './model-loader'
export * from './model-optimizer'
export * from './model-exporter'
export * from './scene-animation'
export * from './scene-asset'
export * from './scene-camera'
export * from './scene-environment'
export * from './scene-interaction'
export * from './scene-lighting'
export * from './scene-normalization'
// What the root offered before the material tool; the material describers
// stay on the `./material-overrides` subpath, out of the main entry's first
// load, as nothing that loads the root reads a model's materials from JSON.
// From their modules, not the subpath's barrel, so the root's import graph
// never reaches the describers and texture readers the barrel also offers.
export {
	applyMaterialOverrides,
	matchMaterialOverrides,
	type MaterialMatchOptions,
	type MaterialOverrideMatch
} from './material-overrides/material-overrides'
export { materialFingerprint } from './material-overrides/material-description'
export {
	MATERIAL_EXTRAS_KEY,
	materialShadows,
	type VectrealMaterialExtras
} from './material-overrides/material-extras'
