# Changelog

## [3.7.0](https://github.com/Vectreal/vectreal-platform/compare/core-v3.6.0...core-v3.7.0) (2026-12-24)


### Features

* **core,publisher:** each studio finish map is sized by the surface it holds and how much of it is seen, within named budgets ([#1695](https://github.com/Vectreal/vectreal-platform/issues/1695)) ([4fbe122](https://github.com/Vectreal/vectreal-platform/commit/4fbe12283662a6e8298ef370851dc6a2ff506837))
* **core,publisher:** each value a texture drives shows that texture as a chip in the Materials tool, and a Textures view lists every image the material reads ([#1703](https://github.com/Vectreal/vectreal-platform/issues/1703)) ([90f95c7](https://github.com/Vectreal/vectreal-platform/commit/90f95c7b556383fb7bb4d948f034e3d596e70139))
* **core,sdk,publisher:** a material preset replaces the model's metal and roughness texture where the original is kept, with a Keep texture switch beside it ([#1706](https://github.com/Vectreal/vectreal-platform/issues/1706)) ([358ccdc](https://github.com/Vectreal/vectreal-platform/commit/358ccdc887f36cdac7fbc6ae47bacfdcfd5d36ab))
* **core,viewer:** match and apply material overrides; a material's own shadow choice ([#1688](https://github.com/Vectreal/vectreal-platform/issues/1688)) ([c4d3aee](https://github.com/Vectreal/vectreal-platform/commit/c4d3aeee8c98c4ef868d4d0943e4e91c8bf5a68f))
* **home:** the sample chair switches between its two fabrics ([#1736](https://github.com/Vectreal/vectreal-platform/issues/1736)) ([7dcddb1](https://github.com/Vectreal/vectreal-platform/commit/7dcddb134d5b97af2466466e839fa9d21e580a15))
* **lighting:** new scenes are lit by the lights their environment holds ([#1685](https://github.com/Vectreal/vectreal-platform/issues/1685)) ([068e4bc](https://github.com/Vectreal/vectreal-platform/commit/068e4bc28234de76f05c124a43ff83fd96dcd142))
* **lighting:** new scenes are lit by the lights their environment holds ([#1685](https://github.com/Vectreal/vectreal-platform/issues/1685)) ([0e5d369](https://github.com/Vectreal/vectreal-platform/commit/0e5d369ac2f9a39bc4c83d058c71881652dca29d))
* **publisher:** a Materials tool edits the model's own materials, shown live and written once per change ([#1690](https://github.com/Vectreal/vectreal-platform/issues/1690)) ([dbd2eed](https://github.com/Vectreal/vectreal-platform/commit/dbd2eed3de257e406191a33d27ff03a89dd9d781))
* **publisher:** a scene creator can turn on zoom and turn buttons for visitors who cannot drag or pinch ([#1767](https://github.com/Vectreal/vectreal-platform/issues/1767)) ([cb63fa6](https://github.com/Vectreal/vectreal-platform/commit/cb63fa649e15a611b542246d3f11321600297bd4))
* **publisher:** a studio finish is rewritten, not baked again, after an edit no bake reads ([#1694](https://github.com/Vectreal/vectreal-platform/issues/1694)) ([4d544f8](https://github.com/Vectreal/vectreal-platform/commit/4d544f883ee868cfce61fb4f64e6269a749ebd98))
* **publisher:** a Variants tool shows a model's material variants on the stage, sets the one the scene opens on and turns on the visitor picker ([#1730](https://github.com/Vectreal/vectreal-platform/issues/1730)) ([bb079a6](https://github.com/Vectreal/vectreal-platform/commit/bb079a60ab08b41f70a255174c33966a577f0824))
* **publisher:** material edits are a scene settings section, applied on every derive ([#1689](https://github.com/Vectreal/vectreal-platform/issues/1689)) ([470f705](https://github.com/Vectreal/vectreal-platform/commit/470f705e6ca55fdd490e412272ad2366c5825e91))
* **publisher:** the Materials tool says which values look implausible, with a fix one click applies ([#1692](https://github.com/Vectreal/vectreal-platform/issues/1692)) ([6fb7d81](https://github.com/Vectreal/vectreal-platform/commit/6fb7d815608040a0d11c4b39b6c3c88e9cbbdf95))
* **scenes:** convert normalized scenes to their model's own size, once ([#1686](https://github.com/Vectreal/vectreal-platform/issues/1686)) ([87c22bd](https://github.com/Vectreal/vectreal-platform/commit/87c22bd0452d34eb4a3dce6019550c77779370c7))
* **viewer:** a built-in picker switches a model's material variants, as a track while they fit and the camera switcher's stepper when they do not ([#1726](https://github.com/Vectreal/vectreal-platform/issues/1726)) ([7510316](https://github.com/Vectreal/vectreal-platform/commit/75103169aef9f765e6d65c4298d1d025beac9bee))
* **viewer:** a model's material variants are listed and switched by name from the viewer, the embed SDK and the scene settings ([#1722](https://github.com/Vectreal/vectreal-platform/issues/1722)) ([b5dd34c](https://github.com/Vectreal/vectreal-platform/commit/b5dd34c95928347ad8ae2823691dff36a8108bf9))
* **viewer:** each material variant leads with a swatch cropped from its own base color texture ([#1755](https://github.com/Vectreal/vectreal-platform/issues/1755)) ([6efa67b](https://github.com/Vectreal/vectreal-platform/commit/6efa67b6e613973d5631fbf1129194e61e2d443b))
* **viewer:** zoom, turn and reset buttons at the right edge, for visitors who cannot drag or pinch ([#1766](https://github.com/Vectreal/vectreal-platform/issues/1766)) ([ba7d526](https://github.com/Vectreal/vectreal-platform/commit/ba7d526ef4e3f53c4369e5353a0b8e55c114b609))


### Bug Fixes

* **core,viewer:** the studio finish bakes honor a material's Cast and Receive shadow choices ([#1699](https://github.com/Vectreal/vectreal-platform/issues/1699)) ([f354c98](https://github.com/Vectreal/vectreal-platform/commit/f354c9851267b541330268137e72ac49c4d6cbb1))
* **core:** a bake is written onto every material a material variant can put on the baked part ([#1723](https://github.com/Vectreal/vectreal-platform/issues/1723)) ([6efa61f](https://github.com/Vectreal/vectreal-platform/commit/6efa61ff4dbc414186df6b5ab11d1606fe5e86c1))
* **core:** a bake ray passes a surface lying on the one it left, as a decal or a doubled panel does ([#1696](https://github.com/Vectreal/vectreal-platform/issues/1696)) ([2696eff](https://github.com/Vectreal/vectreal-platform/commit/2696eff1c468341de5c83f27047b13aa8059429f))
* **core:** the occlusion bake is smoothed over each surface, so its ray noise no longer shows as patches ([#1697](https://github.com/Vectreal/vectreal-platform/issues/1697)) ([603a6b5](https://github.com/Vectreal/vectreal-platform/commit/603a6b5b90e0dee2c11ab8c42304c469ab5e9b80))
* **core:** the studio finish's UV layout goes in the first set no texture reads, so one part's unused sets no longer refuse it for every material ([#1701](https://github.com/Vectreal/vectreal-platform/issues/1701)) ([c76a940](https://github.com/Vectreal/vectreal-platform/commit/c76a94040ee014edb1eb8b3272dc6a157aa26dfd))
* **publisher:** a camera keeps its framing when written in the phone frame, and Look through writes only a moved view ([#1753](https://github.com/Vectreal/vectreal-platform/issues/1753)) ([94cfa8e](https://github.com/Vectreal/vectreal-platform/commit/94cfa8ebae251b992b6a65525b239c9d50012156))
* **publisher:** every camera owns its lens, and one rule says when your view has its own ([#1749](https://github.com/Vectreal/vectreal-platform/issues/1749)) ([44e7183](https://github.com/Vectreal/vectreal-platform/commit/44e718300b3301965c639ffb7fffcf9e3a2d638c))

## [3.6.0](https://github.com/Vectreal/vectreal-platform/compare/core-v3.5.0...core-v3.6.0) (2026-12-05)


### Features

* **app:** a new environment light takes the brightest free bright spot ([#1570](https://github.com/Vectreal/vectreal-platform/issues/1570)) ([e062e0b](https://github.com/Vectreal/vectreal-platform/commit/e062e0b74b11238f20818d05f75897164153721f))
* **core:** a saved camera carries its own visitor limits, resolved with the scene-wide fallback ([#1461](https://github.com/Vectreal/vectreal-platform/issues/1461)) ([b3b39fa](https://github.com/Vectreal/vectreal-platform/commit/b3b39fa7ba71c3d53f16b40455d6f0de905716c8))
* **core:** each camera chooses how it fits a narrower screen ([#1638](https://github.com/Vectreal/vectreal-platform/issues/1638)) ([63641ad](https://github.com/Vectreal/vectreal-platform/commit/63641ad0ad438302ac791b2487b9e1bee98839ce))
* **embed:** a scene set to load on click shows its poster and loads nothing until the click ([#1479](https://github.com/Vectreal/vectreal-platform/issues/1479)) ([1ffbcec](https://github.com/Vectreal/vectreal-platform/commit/1ffbcec1bbc5f5ff18e6d7b82087f223fa95a5e7))
* **publisher:** move a camera with Turn, Height and Distance in its Position controls ([#1528](https://github.com/Vectreal/vectreal-platform/issues/1528)) ([afad8ff](https://github.com/Vectreal/vectreal-platform/commit/afad8fff3ea2126b3c32356f072ad21e9e4f85b4))
* **scene:** a scene's lighting can store up to four local lights, Glow and Spot ([#1506](https://github.com/Vectreal/vectreal-platform/issues/1506)) ([d0681f2](https://github.com/Vectreal/vectreal-platform/commit/d0681f2d54f84153e3c4066c60a7f428d85a57c1))
* **viewer:** a scene light can show its beam in the air ([#1584](https://github.com/Vectreal/vectreal-platform/issues/1584)) ([fd0f150](https://github.com/Vectreal/vectreal-platform/commit/fd0f150b2670e3e61d9c6a56195cdaa3e4b7474e))
* **viewer:** auto rotate and double-click focus are set per camera ([#1598](https://github.com/Vectreal/vectreal-platform/issues/1598)) ([ddb5f96](https://github.com/Vectreal/vectreal-platform/commit/ddb5f96a325caa67730469692edc4f521edc0e76))
* **viewer:** cameras inside the model widen the view on narrow screens instead of backing off ([#1628](https://github.com/Vectreal/vectreal-platform/issues/1628)) ([f2b03a5](https://github.com/Vectreal/vectreal-platform/commit/f2b03a5b5beef781824081c558a41643453936f3))
* **viewer:** drag a shown camera's body, orbit ring and distance handle in the scene ([#1538](https://github.com/Vectreal/vectreal-platform/issues/1538)) ([3be9601](https://github.com/Vectreal/vectreal-platform/commit/3be96012b6d04a09572b96c23e5b5ecc1aad689d))
* **viewer:** each camera chooses whether visitors stay outside the model ([#1641](https://github.com/Vectreal/vectreal-platform/issues/1641)) ([01042de](https://github.com/Vectreal/vectreal-platform/commit/01042defac927891f88a6e6232958224083763d0))
* **viewer:** the viewer draws a scene's local lights, Glow and Spot, without shadows ([#1510](https://github.com/Vectreal/vectreal-platform/issues/1510)) ([01593fc](https://github.com/Vectreal/vectreal-platform/commit/01593fcdeafcd9e1fe2b150cc77fead1e1c53b03))
* **viewer:** the viewer ships a three-free poster a host shows until a visitor asks for the scene ([#1473](https://github.com/Vectreal/vectreal-platform/issues/1473)) ([c5569f8](https://github.com/Vectreal/vectreal-platform/commit/c5569f84b0a21400721fe9692e8f14af408a2ad9))


### Bug Fixes

* **core:** a converted model writes each shared picture once ([#1519](https://github.com/Vectreal/vectreal-platform/issues/1519)) ([eef7b25](https://github.com/Vectreal/vectreal-platform/commit/eef7b257e5e1d12908beab7bfc7a3bac9020d1c1)), closes [#1515](https://github.com/Vectreal/vectreal-platform/issues/1515)
* **core:** a GLB export leaves out clips with nothing to animate ([#1520](https://github.com/Vectreal/vectreal-platform/issues/1520)) ([0c6ce1b](https://github.com/Vectreal/vectreal-platform/commit/0c6ce1b9aed42b6b48159ff618748fe5a8a250e7)), closes [#1516](https://github.com/Vectreal/vectreal-platform/issues/1516)
* **core:** an STL is read as millimeters ([#1521](https://github.com/Vectreal/vectreal-platform/issues/1521)) ([f39fb9f](https://github.com/Vectreal/vectreal-platform/commit/f39fb9f27fe8b433873a816beff9e39de91e19b0)), closes [#1517](https://github.com/Vectreal/vectreal-platform/issues/1517)
* **core:** take three from the host, so its objects are the host's three ([#1466](https://github.com/Vectreal/vectreal-platform/issues/1466)) ([bbf3fe6](https://github.com/Vectreal/vectreal-platform/commit/bbf3fe61f1b3d71bf5ab718d82214bdecb5c2631))
* **viewer:** a lens edit to the camera in view keeps the view where it is ([#1452](https://github.com/Vectreal/vectreal-platform/issues/1452)) ([1bcc0d0](https://github.com/Vectreal/vectreal-platform/commit/1bcc0d05bc2b82da0cec014fb0a935f75a973fdb))
* **viewer:** a view put back keeps the narrow screens choice it was shown with ([#1643](https://github.com/Vectreal/vectreal-platform/issues/1643)) ([d56ea89](https://github.com/Vectreal/vectreal-platform/commit/d56ea892c1510f2bda3baada1d1d218eb3363eae))


### Performance Improvements

* **packages:** remove whitespace from the published ES output ([#1527](https://github.com/Vectreal/vectreal-platform/issues/1527)) ([cf6d32a](https://github.com/Vectreal/vectreal-platform/commit/cf6d32a6e580c18d94eec36ccb0f5706f53f3a6c))

## [3.5.0](https://github.com/Vectreal/vectreal-platform/compare/core-v3.4.0...core-v3.5.0) (2026-11-27)


### Features

* **home:** the hero draws the camera as the publisher ships it with the Soft studio finish ([#1421](https://github.com/Vectreal/vectreal-platform/issues/1421)) ([3870cee](https://github.com/Vectreal/vectreal-platform/commit/3870cee9a4c264ef632d94c40b37bd358be443ae))
* **hooks:** the model loader says where a load is: phase, bytes and files ([#1376](https://github.com/Vectreal/vectreal-platform/issues/1376)) ([02e539e](https://github.com/Vectreal/vectreal-platform/commit/02e539eadc6f2c6d19fd0c55fddd69f9a828b409))
* load environment maps compressed as gain map JPEGs ([#1315](https://github.com/Vectreal/vectreal-platform/issues/1315)) ([619e7c6](https://github.com/Vectreal/vectreal-platform/commit/619e7c650c20813d4826b286c215db8be256e3b7))
* **platform:** every model the publisher and converter open goes through the loader ([#1389](https://github.com/Vectreal/vectreal-platform/issues/1389)) ([907c17a](https://github.com/Vectreal/vectreal-platform/commit/907c17a6b27a5a51439946159675d02cf003978d))
* **viewer:** accessible name, keyboard orbit and zoom, still auto-rotate under reduced motion ([#1290](https://github.com/Vectreal/vectreal-platform/issues/1290)) ([0683046](https://github.com/Vectreal/vectreal-platform/commit/06830460e14d29766378ce571f9a7f1c152f426f))
* **viewer:** double-click or double-tap to focus ([#1292](https://github.com/Vectreal/vectreal-platform/issues/1292)) ([a5935a7](https://github.com/Vectreal/vectreal-platform/commit/a5935a7b89b325debd1645dd2d8e864b72b8fe3b))
* **viewer:** first-time interaction hint and How to move in the info popover ([#1309](https://github.com/Vectreal/vectreal-platform/issues/1309)) ([c6d36f7](https://github.com/Vectreal/vectreal-platform/commit/c6d36f7be4ec989cf08c468b3f4f7f1d81c37a7b))
* **viewer:** no bare stage when a scene scrolls back into view, and Unload when off-screen as a publish setting ([#1347](https://github.com/Vectreal/vectreal-platform/issues/1347)) ([0df7936](https://github.com/Vectreal/vectreal-platform/commit/0df7936b7a65ea25a1bcb9eff04401174f067851))
* **viewer:** one typed message catalog for the viewer's words, each language loaded only when shown ([#1348](https://github.com/Vectreal/vectreal-platform/issues/1348)) ([55eed3a](https://github.com/Vectreal/vectreal-platform/commit/55eed3a5151742cddfe56ac1524f017ec4846a9b))
* **viewer:** optional full screen button for published scenes ([#1291](https://github.com/Vectreal/vectreal-platform/issues/1291)) ([4795e89](https://github.com/Vectreal/vectreal-platform/commit/4795e8939d570f9f2087362481e5781b22c34f0c))
* **viewer:** tap to activate, chosen per scene in Publish &gt; Viewer ([#1344](https://github.com/Vectreal/vectreal-platform/issues/1344)) ([0c1e1f5](https://github.com/Vectreal/vectreal-platform/commit/0c1e1f5e7b4ae18e35d2177526454522c2c23add))
* **viewer:** the viewer shows and reports where a load is ([#1388](https://github.com/Vectreal/vectreal-platform/issues/1388)) ([e8a6127](https://github.com/Vectreal/vectreal-platform/commit/e8a6127bbaacb99e9a571a242acdc6f454055acd))


### Bug Fixes

* **api:** hold camera writes to the core camera schema, and repair stored cameras on every read a client sends back ([#1392](https://github.com/Vectreal/vectreal-platform/issues/1392)) ([a418311](https://github.com/Vectreal/vectreal-platform/commit/a418311ee4e0dd439c80a7667066ed3558c356bb))
* **core:** a UV set laid out for the studio-finish bake gets a map sized by the materials it holds ([#1423](https://github.com/Vectreal/vectreal-platform/issues/1423)) ([3fe09e6](https://github.com/Vectreal/vectreal-platform/commit/3fe09e6ef970c192c8bbfed824fb33da6e335d87))
* **core:** an STL with zero facet normals converts lit from the front, not the side ([#1354](https://github.com/Vectreal/vectreal-platform/issues/1354)) ([afe7a7a](https://github.com/Vectreal/vectreal-platform/commit/afe7a7ac2338a874fd3e71784bef3a1abd3958f4))
* **core:** own the camera rules in one zod schema, and repair stored cameras that fail it ([#1387](https://github.com/Vectreal/vectreal-platform/issues/1387)) ([b9972fb](https://github.com/Vectreal/vectreal-platform/commit/b9972fb4981219032b1465c7cb191bcedd413083))
* **core:** read a Content-Disposition header in one pass that cannot backtrack ([#1427](https://github.com/Vectreal/vectreal-platform/issues/1427)) ([f8b974b](https://github.com/Vectreal/vectreal-platform/commit/f8b974bcfb8dd38f2a1bcbe0f07055cab742b1af))
* **publisher:** a refusal names the models a folder held, or the files a glTF did not get ([#1436](https://github.com/Vectreal/vectreal-platform/issues/1436)) ([3b5d632](https://github.com/Vectreal/vectreal-platform/commit/3b5d632f042cf3ea43ee8c67276451c35ac8d0d8))


### Performance Improvements

* **core:** pack baked occlusion into the metallic-roughness texture when it is safe ([#1406](https://github.com/Vectreal/vectreal-platform/issues/1406)) ([a458ac3](https://github.com/Vectreal/vectreal-platform/commit/a458ac38b4abb5a31081a776dc1da0835fe9bda1))
* **core:** write USDZ textures as JPEG unless their alpha is read ([#1403](https://github.com/Vectreal/vectreal-platform/issues/1403)) ([e5add7b](https://github.com/Vectreal/vectreal-platform/commit/e5add7bc055ea65c80b7e47d8700546eb51738a3))

## [3.4.0](https://github.com/Vectreal/vectreal-platform/compare/core-v3.3.0...core-v3.4.0) (2026-11-04)


### Features

* **core:** add a scene-camera module holding the viewer's camera math ([#1246](https://github.com/Vectreal/vectreal-platform/issues/1246)) ([ba34185](https://github.com/Vectreal/vectreal-platform/commit/ba341851cb2498750f5b1637f93a33903b0394bb))
* **core:** bake studio lights into double-sided materials from their front ([#1270](https://github.com/Vectreal/vectreal-platform/issues/1270)) ([413c9e8](https://github.com/Vectreal/vectreal-platform/commit/413c9e814eec7c492a62281bfaeca483e77b041d))
* **core:** bake the studio finish into a UV set laid out for it where a material's own UVs cannot take it ([#1261](https://github.com/Vectreal/vectreal-platform/issues/1261)) ([4d72ce5](https://github.com/Vectreal/vectreal-platform/commit/4d72ce5c50dd689271915d5f24047824999ffbf9))
* **core:** pace the studio finish bake on GPU work where only the wall clock times it, and fail a slice the GPU never finishes as the new BakeFailureReason 'stalled' ([90c0336](https://github.com/Vectreal/vectreal-platform/commit/90c03366559207c560e707aea6191f55575f497c))
* **core:** plan the light bake without baking, so the publisher says up front what the studio finish can take ([#1256](https://github.com/Vectreal/vectreal-platform/issues/1256)) ([5a7486d](https://github.com/Vectreal/vectreal-platform/commit/5a7486d9defa597b984fbf74fea4342811a75f20))
* **core:** repair a studio bake after a GPU reset and say why one failed ([#1244](https://github.com/Vectreal/vectreal-platform/issues/1244)) ([fbc72ae](https://github.com/Vectreal/vectreal-platform/commit/fbc72ae08939c5c5419fdab0af1171ea1f1c1bab))
* **optimizer:** merge meshes that share a material into one draw ([#1257](https://github.com/Vectreal/vectreal-platform/issues/1257)) ([d25cde6](https://github.com/Vectreal/vectreal-platform/commit/d25cde63b76d55bffb782a0f422b409536306954))
* **viewer:** fly Smart between cameras when a scene sets no transition ([#1267](https://github.com/Vectreal/vectreal-platform/issues/1267)) ([fd456df](https://github.com/Vectreal/vectreal-platform/commit/fd456df3185736d11d61b36f5ea6e8fa8911c946))
* **viewer:** keep each camera's framed subject in view on any viewport ([#1255](https://github.com/Vectreal/vectreal-platform/issues/1255)) ([047d03d](https://github.com/Vectreal/vectreal-platform/commit/047d03d83caa99c7355e8d8994b242c9e5e7f93f))


### Bug Fixes

* **core:** plan Smart's clearance once per flight, so it never slides round the model ([#1279](https://github.com/Vectreal/vectreal-platform/issues/1279)) ([1e62344](https://github.com/Vectreal/vectreal-platform/commit/1e62344fa5621bdf557537a7e52c021ff28fc7d6))
* **core:** zoom a camera flight's lens geometrically, so the framed size never overshoots ([#1272](https://github.com/Vectreal/vectreal-platform/issues/1272)) ([e8b4c1f](https://github.com/Vectreal/vectreal-platform/commit/e8b4c1f3fac2168a8072184b8d7f0c497a36f3d4))
* **viewer:** frame scene thumbnails for their own aspect, as the viewer does ([#1274](https://github.com/Vectreal/vectreal-platform/issues/1274)) ([06baeb8](https://github.com/Vectreal/vectreal-platform/commit/06baeb8a7f736a10b9374855ddaf05b49791702e))
* **viewer:** keep stored shadow bakes and keep visitor surfaces off heavy live bakes ([#1250](https://github.com/Vectreal/vectreal-platform/issues/1250)) ([26c9e4a](https://github.com/Vectreal/vectreal-platform/commit/26c9e4a9d97f99b730ba61601d95179b3fe07364))


### Performance Improvements

* **core:** bake the studio finish's depth with 64 rays per texel instead of 256 ([#1269](https://github.com/Vectreal/vectreal-platform/issues/1269)) ([203b93c](https://github.com/Vectreal/vectreal-platform/commit/203b93cfdf5d69a141d938602b3aa493d9d28623))

## [3.3.0](https://github.com/Vectreal/vectreal-platform/compare/core-v3.2.0...core-v3.3.0) (2026-11-01)


### Features

* **app:** render chrome-ball thumbnails for every lighting setup and map ([#1220](https://github.com/Vectreal/vectreal-platform/issues/1220)) ([ce50b5c](https://github.com/Vectreal/vectreal-platform/commit/ce50b5c3a5de0dca7291b87c3ec73d01d31f135d))
* bake ambient occlusion into the published GLB when the lighting says baked ([#1223](https://github.com/Vectreal/vectreal-platform/issues/1223)) ([4aac0f1](https://github.com/Vectreal/vectreal-platform/commit/4aac0f12f379a3ce770f0d9bd9144a50e34dd302))
* **core:** add the lighting scene setting and resolveLighting ([#1216](https://github.com/Vectreal/vectreal-platform/issues/1216)) ([a614386](https://github.com/Vectreal/vectreal-platform/commit/a614386c5a3984c68c4baca6870bf1d4d2549fd2))
* **core:** bake ambient occlusion into a glTF document's own textures ([#1222](https://github.com/Vectreal/vectreal-platform/issues/1222)) ([80db24e](https://github.com/Vectreal/vectreal-platform/commit/80db24e373a95c8d4c163dbc0d724791c341a608))
* **core:** serve legacy environment and shadows derived from lighting ([#1218](https://github.com/Vectreal/vectreal-platform/issues/1218)) ([f4a586d](https://github.com/Vectreal/vectreal-platform/commit/f4a586ddfe4307d11e53b8179de7a17bda3b4ce7))
* **core:** ship lighting setups placed on each map's measured lights ([#1219](https://github.com/Vectreal/vectreal-platform/issues/1219)) ([04b8be4](https://github.com/Vectreal/vectreal-platform/commit/04b8be4f1f0311ab1753fe8280d3ca8181f32e6d))
* **lighting:** bake the studio lights into a light map at publish ([#1225](https://github.com/Vectreal/vectreal-platform/issues/1225)) ([54f093c](https://github.com/Vectreal/vectreal-platform/commit/54f093c74423eadd6a98ac0c3d71dfd9ef48e0b6))
* **publisher:** one Lighting tool replaces Environment and Shadows ([#1221](https://github.com/Vectreal/vectreal-platform/issues/1221)) ([d575394](https://github.com/Vectreal/vectreal-platform/commit/d575394c6d5ed92a8515f7206bf1bab4f296b1e0))
* **publisher:** show how far the studio finish has drawn ([#1237](https://github.com/Vectreal/vectreal-platform/issues/1237)) ([9a4c6e3](https://github.com/Vectreal/vectreal-platform/commit/9a4c6e32da649da5944136576dacd2036eb5026d))
* **viewer:** draw scenes from lighting, with lights that light and shadow the model ([#1217](https://github.com/Vectreal/vectreal-platform/issues/1217)) ([9b187f9](https://github.com/Vectreal/vectreal-platform/commit/9b187f93f5688a1a163998281daa40edf1df3199))


### Bug Fixes

* **bake:** skip animated parts and trace cutouts by their mask ([#1226](https://github.com/Vectreal/vectreal-platform/issues/1226)) ([a745e42](https://github.com/Vectreal/vectreal-platform/commit/a745e42d5bce6f22712aedc69723f6d3b984a7d5))


### Performance Improvements

* **core:** bake on the GPU in fenced, time-sized slices so the page keeps drawing ([#1232](https://github.com/Vectreal/vectreal-platform/issues/1232)) ([eac82ac](https://github.com/Vectreal/vectreal-platform/commit/eac82ac511bdd2942538e0b8a7241762d5bab14c))
* **publisher:** encode publish textures on several cores ([#1238](https://github.com/Vectreal/vectreal-platform/issues/1238)) ([43ccac8](https://github.com/Vectreal/vectreal-platform/commit/43ccac84cecfa843b696f63e1e920138dd2695b7))

## [3.2.0](https://github.com/Vectreal/vectreal-platform/compare/core-v3.1.0...core-v3.2.0) (2026-10-30)


### Miscellaneous Chores

* **core:** Synchronize vectreal-monorepo versions

## [3.1.0](https://github.com/Vectreal/vectreal-platform/compare/core-v3.0.0...core-v3.1.0) (2026-10-27)


### Features

* **hotspots:** let a marker behind the model stay clickable ([#1202](https://github.com/Vectreal/vectreal-platform/issues/1202)) ([79de557](https://github.com/Vectreal/vectreal-platform/commit/79de55762967c8a77324efa272ebe97b02aa0e28))


### Bug Fixes

* **viewer:** fly between cameras continuously, aimed and model-aware ([#1201](https://github.com/Vectreal/vectreal-platform/issues/1201)) ([961a123](https://github.com/Vectreal/vectreal-platform/commit/961a123bf89b64c50d72fd29154e6a3aa8a7ad97))

## [3.0.0](https://github.com/Vectreal/vectreal-platform/compare/core-v2.1.0...core-v3.0.0) (2026-10-23)


### Features

* **cli:** describe_model, a model's bounds, meshes, materials and clips where the viewer places it ([#1177](https://github.com/Vectreal/vectreal-platform/issues/1177)) ([3b8dc04](https://github.com/Vectreal/vectreal-platform/commit/3b8dc04e10aa2d206063c327c88ab00f46ae11dc))
* **cli:** vectreal mcp, a stdio MCP server over one operations module ([#1174](https://github.com/Vectreal/vectreal-platform/issues/1174)) ([d476f1b](https://github.com/Vectreal/vectreal-platform/commit/d476f1b5d691d730539c121007eeadd488043c8d))
* **core:** the publish export runs in Node.js with Draco and KTX2 ([#1156](https://github.com/Vectreal/vectreal-platform/issues/1156)) ([9d15473](https://github.com/Vectreal/vectreal-platform/commit/9d1547306e39dd37ed3559ab454d323f7bf68a05))
* **hooks:** load a model from a URL ([#1045](https://github.com/Vectreal/vectreal-platform/issues/1045)) ([645fa06](https://github.com/Vectreal/vectreal-platform/commit/645fa06eb76999505afcdc6d9fbaac2c3eb1f68c))
* **normalize:** place generated models at real size inside a 15 MB budget ([#1138](https://github.com/Vectreal/vectreal-platform/issues/1138)) ([367ec5a](https://github.com/Vectreal/vectreal-platform/commit/367ec5a91fe1c9b4bdfbecc0a25880d8f1065ddc))
* **publisher:** let authors hide the way back from a hotspot view ([#1083](https://github.com/Vectreal/vectreal-platform/issues/1083)) ([0fd8f64](https://github.com/Vectreal/vectreal-platform/commit/0fd8f64406dd96c3fc9ffaba78885cec0f897a19))
* **viewer:** draw a camera switcher when a scene has more than one camera ([#1019](https://github.com/Vectreal/vectreal-platform/issues/1019)) ([64f7925](https://github.com/Vectreal/vectreal-platform/commit/64f792523dc6681de697e93a5577d4baa81c315d))
* **viewer:** give scenes a stage for the shadow to land on ([#1000](https://github.com/Vectreal/vectreal-platform/issues/1000)) ([2a03d3b](https://github.com/Vectreal/vectreal-platform/commit/2a03d3b1098779676a70079809401145b2e83733))
* **viewer:** load a model from a URL with the src prop ([#1046](https://github.com/Vectreal/vectreal-platform/issues/1046)) ([a34a96f](https://github.com/Vectreal/vectreal-platform/commit/a34a96ffd2a2adf250dd157eb9fb51b49ebb61c4))
* **viewer:** play a hotspot's linked clip once on activation ([#1113](https://github.com/Vectreal/vectreal-platform/issues/1113)) ([14d16ca](https://github.com/Vectreal/vectreal-platform/commit/14d16ca9ecc09ecf04b7ca683d2d8b8e10063826))


### Bug Fixes

* **core:** advance the optimizer's revision on every document commit ([#1037](https://github.com/Vectreal/vectreal-platform/issues/1037)) ([d40bb3a](https://github.com/Vectreal/vectreal-platform/commit/d40bb3a8061d7500f1843473e06554966e1ab8b7))
* **core:** carry FBX and OBJ materials, images and alpha through conversion, and ignore Sketchfab's non-color vertex colors ([#1073](https://github.com/Vectreal/vectreal-platform/issues/1073)) ([675c748](https://github.com/Vectreal/vectreal-platform/commit/675c748bf0ec5a9fcea69c60e3334d724dfef954))
* **core:** keep a texture's MIME type when naming it ([#1041](https://github.com/Vectreal/vectreal-platform/issues/1041)) ([907b8aa](https://github.com/Vectreal/vectreal-platform/commit/907b8aa59253828b98caf714f73d8dfd285d9085))
* **core:** keep FBX animation, lights, cameras and up axis through conversion ([#982](https://github.com/Vectreal/vectreal-platform/issues/982)) ([07fa6f1](https://github.com/Vectreal/vectreal-platform/commit/07fa6f1aa9824761f572f22deaf2de9191feceae))
* **hooks:** keep every settings field a flat scene payload carries ([#1096](https://github.com/Vectreal/vectreal-platform/issues/1096)) ([837dca9](https://github.com/Vectreal/vectreal-platform/commit/837dca903392bc5cc0ebf5e5f12f749955468ae5))
* **packages:** publish declarations that resolve once installed ([#1111](https://github.com/Vectreal/vectreal-platform/issues/1111)) ([55e57a1](https://github.com/Vectreal/vectreal-platform/commit/55e57a127b4360aa0bd7ad196f75d299963a7726))

## [2.1.0](https://github.com/Vectreal/vectreal-platform/compare/core-v2.0.0...core-v2.1.0) (2026-10-10)


### Bug Fixes

* **core:** commit a texture pass atomically ([#960](https://github.com/Vectreal/vectreal-platform/issues/960)) ([006ab46](https://github.com/Vectreal/vectreal-platform/commit/006ab466d2a536e2b7731977722191c35be49bdd))
* **core:** write glass as transparency in USDZ exports and say so on the converter ([#950](https://github.com/Vectreal/vectreal-platform/issues/950)) ([d9ebdbc](https://github.com/Vectreal/vectreal-platform/commit/d9ebdbc5135ed5ec4540f14d7beddd30b9f1f883))
* **optimization:** derive every result from the original ([#929](https://github.com/Vectreal/vectreal-platform/issues/929)) ([dd0d291](https://github.com/Vectreal/vectreal-platform/commit/dd0d2916cc402893234c7e7aafe2e0536311d859))


### Performance Improvements

* **embed:** remove the load freeze and move scene delivery work to publish time and the edge ([#941](https://github.com/Vectreal/vectreal-platform/issues/941)) ([46a9f1a](https://github.com/Vectreal/vectreal-platform/commit/46a9f1a5c026367139ab286fdccdf2ff9b3b4905))
* **publish:** ship meshopt geometry and KTX2 textures, decoded by every loader ([#944](https://github.com/Vectreal/vectreal-platform/issues/944)) ([004207f](https://github.com/Vectreal/vectreal-platform/commit/004207f67a2677d2764990d7e11cb2bec24e7b60))

## [2.0.0](https://github.com/Vectreal/vectreal-platform/compare/core-v1.0.0...core-v2.0.0) (2026-10-02)


### ⚠ BREAKING CHANGES

* **viewer:** supersample at rest and stop drawing once converged ([#920](https://github.com/Vectreal/vectreal-platform/issues/920))
* @vctrl/core, @vctrl/hooks, @vctrl/viewer and @vctrl/embed ship ES modules only. The .cjs files and the "require" export condition are removed; bundlers and import are unaffected. CommonJS callers need Node.js 20.19 / 22.12 or later, where require() loads ES modules, or a dynamic import(). Import through the package entry points: hooks and core no longer ship *.es.js file names. The embed script-tag file is now an IIFE with the same VectrealEmbed global and the same URL.

### Features

* ship [@vctrl](https://github.com/vctrl) packages as ESM only ([#915](https://github.com/Vectreal/vectreal-platform/issues/915)) ([debe4b0](https://github.com/Vectreal/vectreal-platform/commit/debe4b08b8426e5151f19f03a0135d4a9493a8e4))
* **viewer:** supersample at rest and stop drawing once converged ([#920](https://github.com/Vectreal/vectreal-platform/issues/920)) ([cf8c528](https://github.com/Vectreal/vectreal-platform/commit/cf8c52850f6c34a7c5dfb59862b6acddba3c674b))


### Bug Fixes

* **viewer:** externalize every import of a declared dependency ([#919](https://github.com/Vectreal/vectreal-platform/issues/919)) ([3385845](https://github.com/Vectreal/vectreal-platform/commit/33858459692e2bd25ea7dc8befae2479fcba9675))

## [1.0.0](https://github.com/Vectreal/vectreal-platform/compare/core-v0.25.1...core-v1.0.0) (2026-09-25)


### ⚠ BREAKING CHANGES

* **embed:** `InfoPopoverVectrealFooter` is no longer exported from `@vctrl/viewer`. The info-popover primitives now carry no branding of their own, so a consumer importing it must delete the import and supply their own footer if they want one. The Vectreal mark on hosted embeds is rendered by the platform instead, and is gated on the scene owner's plan.
* **core:** `OptimizationStats` fields are renamed. `vertices` -> `verticesCount`, `triangles` -> `primitivesCount`, `materials` -> `materialsCount`, `textures` -> `textureBytes`, `meshes` -> `meshBytes`. `texturesCount`, `meshesCount` and `textureResolutions` are unchanged.
* **publisher:** `@vctrl/core` makes `ModelOptimizer.ensureModelLoaded` private (`hasModel()` answers the same question) and widens `ExportResult` to include `USDZExportResult`, which an exhaustive consumer switch will notice. `@vctrl/hooks` drops `info` from `OptimizationState`; `useOptimizeModel` still returns it, derived.
* **publisher:** `@vctrl/core` removes `GridProps`, `ShadowType`, `ShadowTypePropBase`, `ContactShadowProps`, `AccumulativeShadowsProps`, `ExportOptions`, `ExportModelOptions`, `ModifiedTextureResources` and `OptimizationStats.nodes`; `exportThreeJSGLB` takes only the object; `optimizeAll` compresses textures unless `textures: false`. `@vctrl/viewer` removes the `gridOptions` prop, `SceneGrid` and `defaultGridOptions`, and renames `defaultShadowOptions` to `defaultShadowsOptions`. `@vctrl/hooks` replaces `load(files)`, `loadFromData` and `loadFromServer` with a single `load(source)`, replaces `isFileLoading` with a `status` union, and removes the `on`/`off` event bus along with `EventTypes`, `EventHandler`, `LoadData`, `SceneLoadOptions` and `SceneDataLoadOptions`.

### Features

* **core,hooks:** the loader reads six formats and resolves every reference through one rule ([#882](https://github.com/Vectreal/vectreal-platform/issues/882)) ([7b52540](https://github.com/Vectreal/vectreal-platform/commit/7b52540233c8258da852be6d3d4374c119e09b16))
* **docs:** two doors, in the browser and in your code ([#904](https://github.com/Vectreal/vectreal-platform/issues/904)) ([cbf4f1e](https://github.com/Vectreal/vectreal-platform/commit/cbf4f1ee8a55f3da853dcf72d6e8edfcb346d629))
* **embed:** author-controlled info popover, plan-gated Vectreal mark ([#828](https://github.com/Vectreal/vectreal-platform/issues/828)) ([d557acb](https://github.com/Vectreal/vectreal-platform/commit/d557acb55ae04f878ee30838052accb3b76767e1))
* **hotspots:** let a hotspot say something ([#831](https://github.com/Vectreal/vectreal-platform/issues/831)) ([d4c9b3d](https://github.com/Vectreal/vectreal-platform/commit/d4c9b3d1d38d3cdd6e2e268b5e9732d3ad7b2970))
* **viewer:** play glTF animation clips ([11ff088](https://github.com/Vectreal/vectreal-platform/commit/11ff0880eb32ef0bda03196fe74de4955452d2f1))


### Bug Fixes

* **animation:** close correctness gaps found in review ([715971d](https://github.com/Vectreal/vectreal-platform/commit/715971d27727cef07c04d6eeca4c7bbddfae7eb0))
* **build:** make the package typecheck gates actually compile something ([#723](https://github.com/Vectreal/vectreal-platform/issues/723)) ([38c6487](https://github.com/Vectreal/vectreal-platform/commit/38c64879a00c1774df970effa09cff38396233ec))
* **core:** count meshes instead of weighing them ([#783](https://github.com/Vectreal/vectreal-platform/issues/783)) ([9000982](https://github.com/Vectreal/vectreal-platform/commit/900098243213a7e8eb862a77f34ef113c21acb19))
* **core:** slugify clip names without a backtracking pattern ([c2ee8be](https://github.com/Vectreal/vectreal-platform/commit/c2ee8be56133056c48e4d1288609c0775d5ebd70))
* **core:** the loader stops claiming it can read USDZ ([#890](https://github.com/Vectreal/vectreal-platform/issues/890)) ([2a3770c](https://github.com/Vectreal/vectreal-platform/commit/2a3770c7039638cf8dee8f80a4da141c00e7a0c3))
* **embed:** serve embeds the published GLB instead of the editor's assets ([#734](https://github.com/Vectreal/vectreal-platform/issues/734)) ([e5a0bf5](https://github.com/Vectreal/vectreal-platform/commit/e5a0bf5a77d1288abe08303ec5b547416a0ffd32))
* **publisher:** move hotspots with the model when normalization rescales it ([#818](https://github.com/Vectreal/vectreal-platform/issues/818)) ([6f4d01c](https://github.com/Vectreal/vectreal-platform/commit/6f4d01c5a3ff7f091ee7afbbb8434d10403fede1))
* **publisher:** one answer to which scene is open ([cbcc863](https://github.com/Vectreal/vectreal-platform/commit/cbcc8632e8137e9aba446293367d6d90f1796146))
* **scene:** a save is billed for what it stores, not what it is replacing ([#889](https://github.com/Vectreal/vectreal-platform/issues/889)) ([41ffe49](https://github.com/Vectreal/vectreal-platform/commit/41ffe49cf2219dd30ed9fbb41616baabd8e6cfef))
* signup return path, search leak, field surfaces and quick wins ([#897](https://github.com/Vectreal/vectreal-platform/issues/897)) ([c3111d8](https://github.com/Vectreal/vectreal-platform/commit/c3111d84b3980d1daf0b7aaa3f4169693051c853))


### Code Refactoring

* **core:** name every metric field by its unit ([#784](https://github.com/Vectreal/vectreal-platform/issues/784)) ([2f7c7d3](https://github.com/Vectreal/vectreal-platform/commit/2f7c7d377a7bfb51199663ad1648895867ebc447))
* **publisher:** leave each write to the one place that owns it ([0b04d08](https://github.com/Vectreal/vectreal-platform/commit/0b04d08075d455d3a963be1553d2f2e52d5c61dc))

## [0.25.1](https://github.com/Vectreal/vectreal-platform/compare/core-v0.25.0...core-v0.25.1) (2026-08-08)


### Bug Fixes

* **core:** keep the pristine baseline when syncing the worker's output ([a2e5654](https://github.com/Vectreal/vectreal-platform/commit/a2e5654f6a2acd8dc95cb2e9dace3c32436fc826))
* **publisher:** stale scene state across navigation and nonsensical optimization stats ([4152ab1](https://github.com/Vectreal/vectreal-platform/commit/4152ab146770f86930a53b892900978a163ae167))

## [0.25.0](https://github.com/Vectreal/vectreal-platform/compare/core-v0.24.1...core-v0.25.0) (2026-08-04)


### Bug Fixes

* **packages:** match repository.url org casing for npm provenance ([455caa9](https://github.com/Vectreal/vectreal-platform/commit/455caa927ff7a668ea2b6af6a633d9057d69f203))
* **packages:** match repository.url org casing for npm provenance ([7289fdc](https://github.com/Vectreal/vectreal-platform/commit/7289fdcbc5678588acccaf5b650d62a4d70a7e10))

## [0.24.1](https://github.com/Vectreal/vectreal-platform/compare/core-v0.24.0...core-v0.24.1) (2026-08-02)


### Bug Fixes

* **ci:** resolve workspace protocol at publish time and publish via OIDC ([07e4b62](https://github.com/Vectreal/vectreal-platform/commit/07e4b628be16b61f3ddea9c91cc36c052d60bc8f))
* **ci:** resolve workspace protocol at publish time and publish via OIDC ([03b9305](https://github.com/Vectreal/vectreal-platform/commit/03b9305719b1cf67548f62730493ca6e3a84c823))

## [0.24.0](https://github.com/Vectreal/vectreal-platform/compare/core-v0.23.0...core-v0.24.0) (2026-08-01)


### Features

* **publisher:** draco-first optimization pipeline and panel rework ([#652](https://github.com/Vectreal/vectreal-platform/issues/652)) ([1161236](https://github.com/Vectreal/vectreal-platform/commit/1161236d0f4b2461b6b4af1ea4069fdf9da6d9c2))


### Bug Fixes

* **core:** keep sharp out of browser bundles ([#661](https://github.com/Vectreal/vectreal-platform/issues/661)) ([c3e2c47](https://github.com/Vectreal/vectreal-platform/commit/c3e2c4739be38916d6e6094662b3cf76d299c741))
* **draco:** handle optional chaining for Draco optimization toggle ([#621](https://github.com/Vectreal/vectreal-platform/issues/621)) ([481c72c](https://github.com/Vectreal/vectreal-platform/commit/481c72c05af1e3e189a0708d4d2e707be680ccd3))
* **publisher:** scene size inflation and stale model reloads ([#653](https://github.com/Vectreal/vectreal-platform/issues/653)) ([9c5da02](https://github.com/Vectreal/vectreal-platform/commit/9c5da02f3f524337b5d715ff5454ac4687fc73e3))

## [0.23.0](https://github.com/Vectreal/vectreal-platform/compare/core-v0.22.0...core-v0.23.0) (2026-07-03)


### Features

* **core:** accept Uint8Array asset bytes and add scene asset ref types ([794eea0](https://github.com/Vectreal/vectreal-platform/commit/794eea0aceda135d3c7ecc263227752f8499ffa6))


### Performance Improvements

* **viewer:** direct GLTFLoader parse path for view-only scene loading ([c3c148d](https://github.com/Vectreal/vectreal-platform/commit/c3c148dc8cb6194cb5555982688046017f595ac4))

## [0.22.0](https://github.com/Vectreal/vectreal-platform/compare/core-v0.21.0...core-v0.22.0) (2026-07-01)


### Features

* **core:** add NormalizationOptions type to SceneSettings ([47e6cb3](https://github.com/Vectreal/vectreal-platform/commit/47e6cb3e24039752a85b676a9a0878efc6642aeb))
* enhance @vctrl/core documentation and improve package structure ([f74b8c8](https://github.com/Vectreal/vectreal-platform/commit/f74b8c881b0dad4ef35da0013492adfd5bde0ed9))
* enhance @vctrl/core documentation and improve package structure ([6599388](https://github.com/Vectreal/vectreal-platform/commit/65993883139d8fb0ab52839b14068276f482642a))
* Implement shadow bake persistence and garbage collection ([003f962](https://github.com/Vectreal/vectreal-platform/commit/003f962bcaf773fe58015412536fd5eb9b8c3f68))
* **optimization:** migrate to Supabase Edge Functions & Storage ([#554](https://github.com/Vectreal/vectreal-platform/issues/554)) ([420f94a](https://github.com/Vectreal/vectreal-platform/commit/420f94a5ee6c1cecf35b98d0bc9695922b2bf122))
* **viewer:** add accumulative shadow baking features and related components ([08427b6](https://github.com/Vectreal/vectreal-platform/commit/08427b6f4ea0e9ae2ea8849de2f0dd8627b0af07))
* **viewer:** add accumulative shadow baking features and related components ([17d14c5](https://github.com/Vectreal/vectreal-platform/commit/17d14c55aff0b1b1d825ec5c56388e18c8334858))

## [0.21.0](https://github.com/Vectreal/vectreal-platform/compare/core-v0.20.0...core-v0.21.0) (2026-05-21)


### Features

* implement camera system improvements and enhance bounds handling ([#511](https://github.com/Vectreal/vectreal-platform/issues/511)) ([15e0789](https://github.com/Vectreal/vectreal-platform/commit/15e078911bca650528d162d5b224f3d289ffbaef))

## [0.20.0](https://github.com/Vectreal/vectreal-platform/compare/core-v0.19.0...core-v0.20.0) (2026-05-12)


### Miscellaneous Chores

* **core:** Synchronize vectreal-monorepo versions

## [0.19.0](https://github.com/Vectreal/vectreal-platform/compare/core-v0.18.0...core-v0.19.0) (2026-05-10)


### Bug Fixes

* eliminate Vite v8 build warnings — upgrade plugin-react to v6, suppress Node.js dynamic import noise ([#445](https://github.com/Vectreal/vectreal-platform/issues/445)) ([211e188](https://github.com/Vectreal/vectreal-platform/commit/211e188b00130486c38904fe2cff584261a6702f))

## [0.18.0](https://github.com/Vectreal/vectreal-platform/compare/core-v0.17.0...core-v0.18.0) (2026-04-30)


### Features

* add camera transition and snapshot functionality ([#435](https://github.com/Vectreal/vectreal-platform/issues/435)) ([da2de12](https://github.com/Vectreal/vectreal-platform/commit/da2de12c51376877b1cbf6e87066383024aff78a))

## [0.17.0](https://github.com/Vectreal/vectreal-platform/compare/core-v0.16.2...core-v0.17.0) (2026-04-13)


### Features

* update dashboard action buttons and sidebar links ([#403](https://github.com/Vectreal/vectreal-platform/issues/403)) ([c144470](https://github.com/Vectreal/vectreal-platform/commit/c1444705dce5bd9a625880d0a8d9535f240aa353))

## [0.16.2](https://github.com/Vectreal/vectreal-platform/compare/core-v0.16.1...core-v0.16.2) (2026-04-12)


### Miscellaneous Chores

* **core:** Synchronize vectreal-monorepo versions

## [0.16.1](https://github.com/Vectreal/vectreal-platform/compare/core-v0.16.0...core-v0.16.1) (2026-04-11)


### Miscellaneous Chores

* **core:** Synchronize vectreal-monorepo versions

## [0.16.0](https://github.com/Vectreal/vectreal-platform/compare/core-v0.15.0...core-v0.16.0) (2026-04-11)


### Features

* remove ground configuration and related components from environ… ([#386](https://github.com/Vectreal/vectreal-platform/issues/386)) ([55f65ad](https://github.com/Vectreal/vectreal-platform/commit/55f65ad9230be108e85fc3c3b717821674f3f16b))

## [0.15.0](https://github.com/Vectreal/vectreal-platform/compare/core-v0.14.0...core-v0.15.0) (2026-04-08)


### Features

* add documentation links and improve footer with rotating text; enhance home page with FAQ section ([9c54eec](https://github.com/Vectreal/vectreal-platform/commit/9c54eec28837879acabda00e1673915ccf33afe2))
* Add GridBg component and integrate it into the HomePage; enhance scene bounds and camera options in VectrealViewer ([8c1dc8d](https://github.com/Vectreal/vectreal-platform/commit/8c1dc8da997b774314e83468fe7cf6248baada84))
* add model exporter, loader, and optimizer modules as core package ([3725193](https://github.com/Vectreal/vectreal-platform/commit/372519345f5cd6d3d0be4011e7addd23e947202e))
* add scene asset utilities for URI normalization, MIME type detection, and base64 handling ([d81826d](https://github.com/Vectreal/vectreal-platform/commit/d81826d4c8d416ac4e187d3300c5aa6d4eae4a0a))
* enhance camera configuration and management across scene components ([fd218e6](https://github.com/Vectreal/vectreal-platform/commit/fd218e69bf476dd2011bba94f81f98a1b2ae51ff))
* enhance CI/CD workflows with quality gate and build steps ([b5ad615](https://github.com/Vectreal/vectreal-platform/commit/b5ad6156cb051d9b623f98a2b6ca589dbf5a89f2))
* enhance CI/CD workflows with quality gate and build steps ([1b7030b](https://github.com/Vectreal/vectreal-platform/commit/1b7030be629b5bffdf5a95ae05893950f76fac68))
* enhance deployment workflows and configurations for Cloud Run services, add caching and access control improvements ([249da35](https://github.com/Vectreal/vectreal-platform/commit/249da3514d827c1268fd52ef9989b22743f42b8a))
* enhance model optimization and texture handling ([089f27a](https://github.com/Vectreal/vectreal-platform/commit/089f27a29a7f4160d1c2fd6b7c3c8e0a14941033))
* enhance model optimization and texture handling ([a98bb0c](https://github.com/Vectreal/vectreal-platform/commit/a98bb0c2fa6cfdf123835be7c093175b2ba1ae5b))
* enhance scene asset utilities with improved MIME type handling and base64 normalization ([3f410b8](https://github.com/Vectreal/vectreal-platform/commit/3f410b871ecb23580e56a8b4d5f4feae3f547c31))
* enhance scene metadata handling and settings management ([8ffc99b](https://github.com/Vectreal/vectreal-platform/commit/8ffc99b2eabd7fd83c78c0b581c6cf8c7f7e1073))
* Enhance scene persistence and statistics tracking ([58735f6](https://github.com/Vectreal/vectreal-platform/commit/58735f6d8f1738630ab4d2e749f44ae77508a125))
* enhance shared components and utils, add mobile navigation for docs ([b424033](https://github.com/Vectreal/vectreal-platform/commit/b4240331d005009a424be6058fe4db152775b950))
* enhance texture optimization API with new request structure and error handling ([6ac4d16](https://github.com/Vectreal/vectreal-platform/commit/6ac4d16b120c2178b22528d4d7045615e468982d))
* first-run onboarding wizard + /docs site with Edit on GitHub ([15c48d9](https://github.com/Vectreal/vectreal-platform/commit/15c48d94eec13df39ee2077745e6e8f3d2aaa3e4))
* implement scene publication and revocation functionality ([cf4619f](https://github.com/Vectreal/vectreal-platform/commit/cf4619fbb324a2929bcf88c2ff10e1f139524ebe))
* Refactor and enhance publisher settings components ([2a1eb68](https://github.com/Vectreal/vectreal-platform/commit/2a1eb687e157637d346a89f9ae97333e7265efcc))
* refactor scene and asset handling with improved type definitions and payload resolution ([99e743b](https://github.com/Vectreal/vectreal-platform/commit/99e743b574c158c79af151c1465eb957df7a350a))
* refactor scene and asset handling, improve loading logic and UI components ([31e02bc](https://github.com/Vectreal/vectreal-platform/commit/31e02bc3914666c714c2e8af07d8e816e72cd817))
* Remove official-website in favor of vectreal-platform app ([e805770](https://github.com/Vectreal/vectreal-platform/commit/e805770e672100cb5c026e55f914587d543c3a27))
* Remove official-website in favor of vectreal-platform app ([#198](https://github.com/Vectreal/vectreal-platform/issues/198)) ([3c1019e](https://github.com/Vectreal/vectreal-platform/commit/3c1019ea1950ce1c99247c957e983078b563ce80))
* Update package publishing process to use 'publish' target and add preflight checks ([ccfe373](https://github.com/Vectreal/vectreal-platform/commit/ccfe3736521555e3fd6f23334248dbc3251cbf98))
* **viewer:** enhance canvas component with viewport detection and loading states ([542ce70](https://github.com/Vectreal/vectreal-platform/commit/542ce707225856c7704bfa1ce744b4322c4d42e8))


### Bug Fixes

* Adjust shadow settings and post-processing effects in the viewer; refine scene settings store for better state management ([8c1dc8d](https://github.com/Vectreal/vectreal-platform/commit/8c1dc8da997b774314e83468fe7cf6248baada84))
* update homepage URLs and repository type in package.json files ([#343](https://github.com/Vectreal/vectreal-platform/issues/343)) ([b8d8c69](https://github.com/Vectreal/vectreal-platform/commit/b8d8c691cd632ee95e54708b76630d6194f4a06f))
* Update output paths in project.json to use 'vctrl' prefix ([9737edb](https://github.com/Vectreal/vectreal-platform/commit/9737edb73174db26ee788660fd1bf2d22aaf8d03))
* Update repository URLs in package.json files to point to vectreal-platform ([07e2864](https://github.com/Vectreal/vectreal-platform/commit/07e28644fd331a3c85ce2bbde2dd8bac446546bf))


### Reverts

* remove release-please generated v0.14.0 changelog entry ([#366](https://github.com/Vectreal/vectreal-platform/issues/366)) ([4ef3b61](https://github.com/Vectreal/vectreal-platform/commit/4ef3b617e7b0a14fe5001b5371f67f2d65cdf819))

## [0.12.2](https://github.com/Vectreal/vectreal-platform/compare/workspace-v0.12.1...core-v0.12.2) (2026-04-07)


### Reverts

* remove release-please generated v0.14.0 changelog entry ([#366](https://github.com/Vectreal/vectreal-platform/issues/366)) ([4ef3b61](https://github.com/Vectreal/vectreal-platform/commit/4ef3b617e7b0a14fe5001b5371f67f2d65cdf819))

## [0.12.1](https://github.com/Vectreal/vectreal-platform/compare/core-v0.12.0...core-v0.12.1) (2026-04-07)


### Reverts

* remove release-please generated v0.14.0 changelog entry ([#366](https://github.com/Vectreal/vectreal-platform/issues/366)) ([4ef3b61](https://github.com/Vectreal/vectreal-platform/commit/4ef3b617e7b0a14fe5001b5371f67f2d65cdf819))

## [0.12.0](https://github.com/Vectreal/vectreal-platform/compare/core-v0.11.1...core-v0.12.0) (2026-04-04)


### Bug Fixes

* update homepage URLs and repository type in package.json files ([#343](https://github.com/Vectreal/vectreal-platform/issues/343)) ([b8d8c69](https://github.com/Vectreal/vectreal-platform/commit/b8d8c691cd632ee95e54708b76630d6194f4a06f))

## [0.11.1](https://github.com/Vectreal/vectreal-platform/compare/core-v0.11.0...core-v0.11.1) (2026-04-02)


### Bug Fixes

* Update repository URLs in package.json files to point to vectreal-platform ([07e2864](https://github.com/Vectreal/vectreal-platform/commit/07e28644fd331a3c85ce2bbde2dd8bac446546bf))

## [0.11.0](https://github.com/Vectreal/vectreal-platform/compare/core-v0.10.1...core-v0.11.0) (2026-04-02)


### Features

* Update package publishing process to use 'publish' target and add preflight checks ([ccfe373](https://github.com/Vectreal/vectreal-platform/commit/ccfe3736521555e3fd6f23334248dbc3251cbf98))

## [0.10.1](https://github.com/Vectreal/vectreal-platform/compare/core-v0.10.0...core-v0.10.1) (2026-04-02)


### Bug Fixes

* Update output paths in project.json to use 'vctrl' prefix ([9737edb](https://github.com/Vectreal/vectreal-platform/commit/9737edb73174db26ee788660fd1bf2d22aaf8d03))

## [0.10.0](https://github.com/Vectreal/vectreal-platform/compare/core-v0.9.5...core-v0.10.0) (2026-04-02)


### Features

* add documentation links and improve footer with rotating text; enhance home page with FAQ section ([9c54eec](https://github.com/Vectreal/vectreal-platform/commit/9c54eec28837879acabda00e1673915ccf33afe2))
* Add GridBg component and integrate it into the HomePage; enhance scene bounds and camera options in VectrealViewer ([8c1dc8d](https://github.com/Vectreal/vectreal-platform/commit/8c1dc8da997b774314e83468fe7cf6248baada84))
* add model exporter, loader, and optimizer modules as core package ([3725193](https://github.com/Vectreal/vectreal-platform/commit/372519345f5cd6d3d0be4011e7addd23e947202e))
* add scene asset utilities for URI normalization, MIME type detection, and base64 handling ([d81826d](https://github.com/Vectreal/vectreal-platform/commit/d81826d4c8d416ac4e187d3300c5aa6d4eae4a0a))
* enhance camera configuration and management across scene components ([fd218e6](https://github.com/Vectreal/vectreal-platform/commit/fd218e69bf476dd2011bba94f81f98a1b2ae51ff))
* enhance CI/CD workflows with quality gate and build steps ([b5ad615](https://github.com/Vectreal/vectreal-platform/commit/b5ad6156cb051d9b623f98a2b6ca589dbf5a89f2))
* enhance CI/CD workflows with quality gate and build steps ([1b7030b](https://github.com/Vectreal/vectreal-platform/commit/1b7030be629b5bffdf5a95ae05893950f76fac68))
* enhance deployment workflows and configurations for Cloud Run services, add caching and access control improvements ([249da35](https://github.com/Vectreal/vectreal-platform/commit/249da3514d827c1268fd52ef9989b22743f42b8a))
* enhance model optimization and texture handling ([089f27a](https://github.com/Vectreal/vectreal-platform/commit/089f27a29a7f4160d1c2fd6b7c3c8e0a14941033))
* enhance model optimization and texture handling ([a98bb0c](https://github.com/Vectreal/vectreal-platform/commit/a98bb0c2fa6cfdf123835be7c093175b2ba1ae5b))
* enhance scene asset utilities with improved MIME type handling and base64 normalization ([3f410b8](https://github.com/Vectreal/vectreal-platform/commit/3f410b871ecb23580e56a8b4d5f4feae3f547c31))
* enhance scene metadata handling and settings management ([8ffc99b](https://github.com/Vectreal/vectreal-platform/commit/8ffc99b2eabd7fd83c78c0b581c6cf8c7f7e1073))
* Enhance scene persistence and statistics tracking ([58735f6](https://github.com/Vectreal/vectreal-platform/commit/58735f6d8f1738630ab4d2e749f44ae77508a125))
* enhance shared components and utils, add mobile navigation for docs ([b424033](https://github.com/Vectreal/vectreal-platform/commit/b4240331d005009a424be6058fe4db152775b950))
* enhance texture optimization API with new request structure and error handling ([6ac4d16](https://github.com/Vectreal/vectreal-platform/commit/6ac4d16b120c2178b22528d4d7045615e468982d))
* first-run onboarding wizard + /docs site with Edit on GitHub ([15c48d9](https://github.com/Vectreal/vectreal-platform/commit/15c48d94eec13df39ee2077745e6e8f3d2aaa3e4))
* implement scene publication and revocation functionality ([cf4619f](https://github.com/Vectreal/vectreal-platform/commit/cf4619fbb324a2929bcf88c2ff10e1f139524ebe))
* Refactor and enhance publisher settings components ([2a1eb68](https://github.com/Vectreal/vectreal-platform/commit/2a1eb687e157637d346a89f9ae97333e7265efcc))
* refactor scene and asset handling with improved type definitions and payload resolution ([99e743b](https://github.com/Vectreal/vectreal-platform/commit/99e743b574c158c79af151c1465eb957df7a350a))
* refactor scene and asset handling, improve loading logic and UI components ([31e02bc](https://github.com/Vectreal/vectreal-platform/commit/31e02bc3914666c714c2e8af07d8e816e72cd817))
* Remove official-website in favor of vectreal-platform app ([e805770](https://github.com/Vectreal/vectreal-platform/commit/e805770e672100cb5c026e55f914587d543c3a27))
* Remove official-website in favor of vectreal-platform app ([#198](https://github.com/Vectreal/vectreal-platform/issues/198)) ([3c1019e](https://github.com/Vectreal/vectreal-platform/commit/3c1019ea1950ce1c99247c957e983078b563ce80))
* **viewer:** enhance canvas component with viewport detection and loading states ([542ce70](https://github.com/Vectreal/vectreal-platform/commit/542ce707225856c7704bfa1ce744b4322c4d42e8))


### Bug Fixes

* Adjust shadow settings and post-processing effects in the viewer; refine scene settings store for better state management ([8c1dc8d](https://github.com/Vectreal/vectreal-platform/commit/8c1dc8da997b774314e83468fe7cf6248baada84))

## [0.10.0](https://github.com/Vectreal/vectreal-platform/compare/core-v0.9.5...core-v0.10.0) (2026-04-02)


### Features

* add documentation links and improve footer with rotating text; enhance home page with FAQ section ([9c54eec](https://github.com/Vectreal/vectreal-platform/commit/9c54eec28837879acabda00e1673915ccf33afe2))
* Add GridBg component and integrate it into the HomePage; enhance scene bounds and camera options in VectrealViewer ([8c1dc8d](https://github.com/Vectreal/vectreal-platform/commit/8c1dc8da997b774314e83468fe7cf6248baada84))
* add model exporter, loader, and optimizer modules as core package ([3725193](https://github.com/Vectreal/vectreal-platform/commit/372519345f5cd6d3d0be4011e7addd23e947202e))
* add scene asset utilities for URI normalization, MIME type detection, and base64 handling ([d81826d](https://github.com/Vectreal/vectreal-platform/commit/d81826d4c8d416ac4e187d3300c5aa6d4eae4a0a))
* enhance camera configuration and management across scene components ([fd218e6](https://github.com/Vectreal/vectreal-platform/commit/fd218e69bf476dd2011bba94f81f98a1b2ae51ff))
* enhance CI/CD workflows with quality gate and build steps ([b5ad615](https://github.com/Vectreal/vectreal-platform/commit/b5ad6156cb051d9b623f98a2b6ca589dbf5a89f2))
* enhance CI/CD workflows with quality gate and build steps ([1b7030b](https://github.com/Vectreal/vectreal-platform/commit/1b7030be629b5bffdf5a95ae05893950f76fac68))
* enhance deployment workflows and configurations for Cloud Run services, add caching and access control improvements ([249da35](https://github.com/Vectreal/vectreal-platform/commit/249da3514d827c1268fd52ef9989b22743f42b8a))
* enhance model optimization and texture handling ([089f27a](https://github.com/Vectreal/vectreal-platform/commit/089f27a29a7f4160d1c2fd6b7c3c8e0a14941033))
* enhance model optimization and texture handling ([a98bb0c](https://github.com/Vectreal/vectreal-platform/commit/a98bb0c2fa6cfdf123835be7c093175b2ba1ae5b))
* enhance scene asset utilities with improved MIME type handling and base64 normalization ([3f410b8](https://github.com/Vectreal/vectreal-platform/commit/3f410b871ecb23580e56a8b4d5f4feae3f547c31))
* enhance scene metadata handling and settings management ([8ffc99b](https://github.com/Vectreal/vectreal-platform/commit/8ffc99b2eabd7fd83c78c0b581c6cf8c7f7e1073))
* Enhance scene persistence and statistics tracking ([58735f6](https://github.com/Vectreal/vectreal-platform/commit/58735f6d8f1738630ab4d2e749f44ae77508a125))
* enhance shared components and utils, add mobile navigation for docs ([b424033](https://github.com/Vectreal/vectreal-platform/commit/b4240331d005009a424be6058fe4db152775b950))
* enhance texture optimization API with new request structure and error handling ([6ac4d16](https://github.com/Vectreal/vectreal-platform/commit/6ac4d16b120c2178b22528d4d7045615e468982d))
* first-run onboarding wizard + /docs site with Edit on GitHub ([15c48d9](https://github.com/Vectreal/vectreal-platform/commit/15c48d94eec13df39ee2077745e6e8f3d2aaa3e4))
* implement scene publication and revocation functionality ([cf4619f](https://github.com/Vectreal/vectreal-platform/commit/cf4619fbb324a2929bcf88c2ff10e1f139524ebe))
* Refactor and enhance publisher settings components ([2a1eb68](https://github.com/Vectreal/vectreal-platform/commit/2a1eb687e157637d346a89f9ae97333e7265efcc))
* refactor scene and asset handling with improved type definitions and payload resolution ([99e743b](https://github.com/Vectreal/vectreal-platform/commit/99e743b574c158c79af151c1465eb957df7a350a))
* refactor scene and asset handling, improve loading logic and UI components ([31e02bc](https://github.com/Vectreal/vectreal-platform/commit/31e02bc3914666c714c2e8af07d8e816e72cd817))
* Remove official-website in favor of vectreal-platform app ([e805770](https://github.com/Vectreal/vectreal-platform/commit/e805770e672100cb5c026e55f914587d543c3a27))
* Remove official-website in favor of vectreal-platform app ([#198](https://github.com/Vectreal/vectreal-platform/issues/198)) ([3c1019e](https://github.com/Vectreal/vectreal-platform/commit/3c1019ea1950ce1c99247c957e983078b563ce80))
* **viewer:** enhance canvas component with viewport detection and loading states ([542ce70](https://github.com/Vectreal/vectreal-platform/commit/542ce707225856c7704bfa1ce744b4322c4d42e8))


### Bug Fixes

* Adjust shadow settings and post-processing effects in the viewer; refine scene settings store for better state management ([8c1dc8d](https://github.com/Vectreal/vectreal-platform/commit/8c1dc8da997b774314e83468fe7cf6248baada84))
