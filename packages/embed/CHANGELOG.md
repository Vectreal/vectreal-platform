# Changelog

## [3.7.0](https://github.com/Vectreal/vectreal-platform/compare/embed-v3.6.0...embed-v3.7.0) (2026-12-24)


### Features

* **viewer:** a model's material variants are listed and switched by name from the viewer, the embed SDK and the scene settings ([#1722](https://github.com/Vectreal/vectreal-platform/issues/1722)) ([b5dd34c](https://github.com/Vectreal/vectreal-platform/commit/b5dd34c95928347ad8ae2823691dff36a8108bf9))
* **viewer:** emit node_picked when a visitor clicks a part of the model ([#1653](https://github.com/Vectreal/vectreal-platform/issues/1653)) ([39de415](https://github.com/Vectreal/vectreal-platform/commit/39de4157cd9e3db017d66d3ddb68c5b8ec131e03))


### Dependencies

* The following workspace dependencies were updated
  * devDependencies
    * @vctrl/viewer bumped to 3.7.0

## [3.6.0](https://github.com/Vectreal/vectreal-platform/compare/embed-v3.5.0...embed-v3.6.0) (2026-12-05)


### Features

* **embed:** a scene set to load on click shows its poster and loads nothing until the click ([#1479](https://github.com/Vectreal/vectreal-platform/issues/1479)) ([1ffbcec](https://github.com/Vectreal/vectreal-platform/commit/1ffbcec1bbc5f5ff18e6d7b82087f223fa95a5e7))


### Bug Fixes

* **embed:** a click-to-load scene draws its thumbnail once, as the poster ([#1529](https://github.com/Vectreal/vectreal-platform/issues/1529)) ([0700940](https://github.com/Vectreal/vectreal-platform/commit/07009404ba41f5abe8f7205449d77f1b70ea7115))


### Performance Improvements

* **packages:** remove whitespace from the published ES output ([#1527](https://github.com/Vectreal/vectreal-platform/issues/1527)) ([cf6d32a](https://github.com/Vectreal/vectreal-platform/commit/cf6d32a6e580c18d94eec36ccb0f5706f53f3a6c))


### Dependencies

* The following workspace dependencies were updated
  * devDependencies
    * @vctrl/viewer bumped to 3.6.0

## [3.5.0](https://github.com/Vectreal/vectreal-platform/compare/embed-v3.4.0...embed-v3.5.0) (2026-11-27)


### Features

* **embed:** a host page hears a failed load, and ready() waits out silence, not a slow scene ([#1394](https://github.com/Vectreal/vectreal-platform/issues/1394)) ([2943848](https://github.com/Vectreal/vectreal-platform/commit/29438487e38f3d53ffc94b3e65ecaddd6305e92a))
* **viewer:** first-time interaction hint and How to move in the info popover ([#1309](https://github.com/Vectreal/vectreal-platform/issues/1309)) ([c6d36f7](https://github.com/Vectreal/vectreal-platform/commit/c6d36f7be4ec989cf08c468b3f4f7f1d81c37a7b))
* **viewer:** the viewer shows and reports where a load is ([#1388](https://github.com/Vectreal/vectreal-platform/issues/1388)) ([e8a6127](https://github.com/Vectreal/vectreal-platform/commit/e8a6127bbaacb99e9a571a242acdc6f454055acd))


### Dependencies

* The following workspace dependencies were updated
  * devDependencies
    * @vctrl/viewer bumped to 3.5.0

## [3.4.0](https://github.com/Vectreal/vectreal-platform/compare/embed-v3.3.0...embed-v3.4.0) (2026-11-04)


### Bug Fixes

* **viewer:** keep stored shadow bakes and keep visitor surfaces off heavy live bakes ([#1250](https://github.com/Vectreal/vectreal-platform/issues/1250)) ([26c9e4a](https://github.com/Vectreal/vectreal-platform/commit/26c9e4a9d97f99b730ba61601d95179b3fe07364))
* **viewer:** recover from a lost WebGL context or say the scene could not be shown ([#1248](https://github.com/Vectreal/vectreal-platform/issues/1248)) ([1948045](https://github.com/Vectreal/vectreal-platform/commit/1948045eccdbbed26fbd79d4d1aec9e8dc3e20cf))


### Dependencies

* The following workspace dependencies were updated
  * devDependencies
    * @vctrl/viewer bumped to 3.4.0

## [3.3.0](https://github.com/Vectreal/vectreal-platform/compare/embed-v3.2.0...embed-v3.3.0) (2026-11-01)


### Miscellaneous Chores

* **embed:** Synchronize vectreal-monorepo versions


### Dependencies

* The following workspace dependencies were updated
  * devDependencies
    * @vctrl/viewer bumped to 3.3.0

## [3.2.0](https://github.com/Vectreal/vectreal-platform/compare/embed-v3.1.0...embed-v3.2.0) (2026-10-30)


### Miscellaneous Chores

* **embed:** Synchronize vectreal-monorepo versions


### Dependencies

* The following workspace dependencies were updated
  * devDependencies
    * @vctrl/viewer bumped to 3.2.0

## [3.1.0](https://github.com/Vectreal/vectreal-platform/compare/embed-v3.0.0...embed-v3.1.0) (2026-10-27)


### Miscellaneous Chores

* **embed:** Synchronize vectreal-monorepo versions


### Dependencies

* The following workspace dependencies were updated
  * devDependencies
    * @vctrl/viewer bumped to 3.1.0

## [3.0.0](https://github.com/Vectreal/vectreal-platform/compare/embed-v2.1.0...embed-v3.0.0) (2026-10-23)


### Features

* **viewer:** tell the host when the environment map falls back to the room ([#1114](https://github.com/Vectreal/vectreal-platform/issues/1114)) ([ac875ac](https://github.com/Vectreal/vectreal-platform/commit/ac875ac697b1de0c7dd581901130aa39adb3f6be))


### Bug Fixes

* five small catalogue fixes across the embed SDK, viewer and publisher ([#1024](https://github.com/Vectreal/vectreal-platform/issues/1024)) ([2ec80e9](https://github.com/Vectreal/vectreal-platform/commit/2ec80e960a83a9dc4730b7b746014ff586bb39b6))
* **packages:** publish declarations that resolve once installed ([#1111](https://github.com/Vectreal/vectreal-platform/issues/1111)) ([55e57a1](https://github.com/Vectreal/vectreal-platform/commit/55e57a127b4360aa0bd7ad196f75d299963a7726))


### Dependencies

* The following workspace dependencies were updated
  * devDependencies
    * @vctrl/viewer bumped to 3.0.0

## [2.1.0](https://github.com/Vectreal/vectreal-platform/compare/embed-v2.0.0...embed-v2.1.0) (2026-10-10)


### Features

* **viewer:** a way out of a hotspot's camera for visitors and authors ([#942](https://github.com/Vectreal/vectreal-platform/issues/942)) ([a0119d2](https://github.com/Vectreal/vectreal-platform/commit/a0119d2bc641919475687bed48baf908719ff8da))


### Bug Fixes

* **embed:** no command is lost before the viewer can run it ([#924](https://github.com/Vectreal/vectreal-platform/issues/924)) ([c69a3b1](https://github.com/Vectreal/vectreal-platform/commit/c69a3b1b6a727387f62f9450dd14e5701d51189e))


### Dependencies

* The following workspace dependencies were updated
  * devDependencies
    * @vctrl/viewer bumped to 2.1.0

## [2.0.0](https://github.com/Vectreal/vectreal-platform/compare/embed-v1.0.0...embed-v2.0.0) (2026-10-02)


### ⚠ BREAKING CHANGES

* @vctrl/core, @vctrl/hooks, @vctrl/viewer and @vctrl/embed ship ES modules only. The .cjs files and the "require" export condition are removed; bundlers and import are unaffected. CommonJS callers need Node.js 20.19 / 22.12 or later, where require() loads ES modules, or a dynamic import(). Import through the package entry points: hooks and core no longer ship *.es.js file names. The embed script-tag file is now an IIFE with the same VectrealEmbed global and the same URL.

### Features

* ship [@vctrl](https://github.com/vctrl) packages as ESM only ([#915](https://github.com/Vectreal/vectreal-platform/issues/915)) ([debe4b0](https://github.com/Vectreal/vectreal-platform/commit/debe4b08b8426e5151f19f03a0135d4a9493a8e4))


### Bug Fixes

* **embed:** each end of the embed channel listens only to the other ([#923](https://github.com/Vectreal/vectreal-platform/issues/923)) ([fd18bd3](https://github.com/Vectreal/vectreal-platform/commit/fd18bd3bc34f5b4a693a08a7a711fd3fa630fd87))
* **viewer:** externalize every import of a declared dependency ([#919](https://github.com/Vectreal/vectreal-platform/issues/919)) ([3385845](https://github.com/Vectreal/vectreal-platform/commit/33858459692e2bd25ea7dc8befae2479fcba9675))


### Dependencies

* The following workspace dependencies were updated
  * devDependencies
    * @vctrl/viewer bumped to 2.0.0

## [1.0.0](https://github.com/Vectreal/vectreal-platform/compare/embed-v0.25.1...embed-v1.0.0) (2026-09-25)


### ⚠ BREAKING CHANGES

* **embed:** `InfoPopoverVectrealFooter` is no longer exported from `@vctrl/viewer`. The info-popover primitives now carry no branding of their own, so a consumer importing it must delete the import and supply their own footer if they want one. The Vectreal mark on hosted embeds is rendered by the platform instead, and is gated on the scene owner's plan.
* **hooks:** `ShadowsProps` is a plain interface rather than a union discriminated on `type`, so a consumer still passing `type: 'accumulative'` is passing an unknown property.

### Features

* **embed:** author-controlled info popover, plan-gated Vectreal mark ([#828](https://github.com/Vectreal/vectreal-platform/issues/828)) ([d557acb](https://github.com/Vectreal/vectreal-platform/commit/d557acb55ae04f878ee30838052accb3b76767e1))
* **hotspots:** let a hotspot say something ([#831](https://github.com/Vectreal/vectreal-platform/issues/831)) ([d4c9b3d](https://github.com/Vectreal/vectreal-platform/commit/d4c9b3d1d38d3cdd6e2e268b5e9732d3ad7b2970))
* **viewer:** play glTF animation clips ([11ff088](https://github.com/Vectreal/vectreal-platform/commit/11ff0880eb32ef0bda03196fe74de4955452d2f1))


### Bug Fixes

* **build:** make the package typecheck gates actually compile something ([#723](https://github.com/Vectreal/vectreal-platform/issues/723)) ([38c6487](https://github.com/Vectreal/vectreal-platform/commit/38c64879a00c1774df970effa09cff38396233ec))
* **hooks:** keep a failed upload from hiding a failed scene load ([5e9676f](https://github.com/Vectreal/vectreal-platform/commit/5e9676f01f61aa53ab74ec3e3fb2d78283fe7045))


### Dependencies

* The following workspace dependencies were updated
  * devDependencies
    * @vctrl/viewer bumped to 1.0.0

## [0.25.1](https://github.com/Vectreal/vectreal-platform/compare/embed-v0.25.0...embed-v0.25.1) (2026-08-08)


### Miscellaneous Chores

* **embed:** Synchronize vectreal-monorepo versions

## [0.25.0](https://github.com/Vectreal/vectreal-platform/compare/embed-v0.24.1...embed-v0.25.0) (2026-08-04)


### Bug Fixes

* **packages:** match repository.url org casing for npm provenance ([455caa9](https://github.com/Vectreal/vectreal-platform/commit/455caa927ff7a668ea2b6af6a633d9057d69f203))
* **packages:** match repository.url org casing for npm provenance ([7289fdc](https://github.com/Vectreal/vectreal-platform/commit/7289fdcbc5678588acccaf5b650d62a4d70a7e10))

## [0.24.1](https://github.com/Vectreal/vectreal-platform/compare/embed-v0.24.0...embed-v0.24.1) (2026-08-02)


### Bug Fixes

* **ci:** resolve workspace protocol at publish time and publish via OIDC ([07e4b62](https://github.com/Vectreal/vectreal-platform/commit/07e4b628be16b61f3ddea9c91cc36c052d60bc8f))
* **ci:** resolve workspace protocol at publish time and publish via OIDC ([03b9305](https://github.com/Vectreal/vectreal-platform/commit/03b9305719b1cf67548f62730493ca6e3a84c823))

## [0.24.0](https://github.com/Vectreal/vectreal-platform/compare/embed-v0.22.0...embed-v0.24.0) (2026-08-01)


### Features

* **platform:** split /embed from /preview ([#662](https://github.com/Vectreal/vectreal-platform/issues/662)) ([19d9ec5](https://github.com/Vectreal/vectreal-platform/commit/19d9ec5cfa63a83fd04efbebb16ccac588fc325b))

## [0.22.0](https://github.com/Vectreal/vectreal-platform/compare/embed-v0.21.0...embed-v0.22.0) (2026-07-01)


### Features

* enhance @vctrl/core documentation and improve package structure ([f74b8c8](https://github.com/Vectreal/vectreal-platform/commit/f74b8c881b0dad4ef35da0013492adfd5bde0ed9))
* enhance @vctrl/core documentation and improve package structure ([6599388](https://github.com/Vectreal/vectreal-platform/commit/65993883139d8fb0ab52839b14068276f482642a))
* enhance mock shop embed client and section with improved UI elements and interactions ([#529](https://github.com/Vectreal/vectreal-platform/issues/529)) ([0a9a780](https://github.com/Vectreal/vectreal-platform/commit/0a9a780bb7e593049a2cf0c835adc6a093c54ad1))

## [0.21.0](https://github.com/Vectreal/vectreal-platform/compare/embed-v0.20.0...embed-v0.21.0) (2026-05-21)


### Features

* **embed:** update package version to 0.20.0 and configure release settings ([#526](https://github.com/Vectreal/vectreal-platform/issues/526)) ([7d6aa97](https://github.com/Vectreal/vectreal-platform/commit/7d6aa97ecf5f372ac46aec4cc72a4d294b7fcdfa))
* Remove official-website in favor of vectreal-platform app ([#198](https://github.com/Vectreal/vectreal-platform/issues/198)) ([3c1019e](https://github.com/Vectreal/vectreal-platform/commit/3c1019ea1950ce1c99247c957e983078b563ce80))


### Reverts

* remove release-please generated v0.14.0 changelog entry ([#366](https://github.com/Vectreal/vectreal-platform/issues/366)) ([4ef3b61](https://github.com/Vectreal/vectreal-platform/commit/4ef3b617e7b0a14fe5001b5371f67f2d65cdf819))
