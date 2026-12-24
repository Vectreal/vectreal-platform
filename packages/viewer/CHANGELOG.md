# Changelog

## [3.7.0](https://github.com/Vectreal/vectreal-platform/compare/viewer-v3.6.0...viewer-v3.7.0) (2026-12-24)


### Features

* **core,viewer:** match and apply material overrides; a material's own shadow choice ([#1688](https://github.com/Vectreal/vectreal-platform/issues/1688)) ([c4d3aee](https://github.com/Vectreal/vectreal-platform/commit/c4d3aeee8c98c4ef868d4d0943e4e91c8bf5a68f))
* **core,viewer:** upgrade three-mesh-bvh to 0.10 ([#1668](https://github.com/Vectreal/vectreal-platform/issues/1668)) ([475aaca](https://github.com/Vectreal/vectreal-platform/commit/475aacae84e53c963cf4e4f06ea6ac2a711f770c))
* **publisher:** a model's own glTF cameras become scene cameras on its first open ([#1687](https://github.com/Vectreal/vectreal-platform/issues/1687)) ([f0343b3](https://github.com/Vectreal/vectreal-platform/commit/f0343b3c3a72b3c1fdf4eb30e13f9af97aaeae14))
* **viewer:** a built-in picker switches a model's material variants, as a track while they fit and the camera switcher's stepper when they do not ([#1726](https://github.com/Vectreal/vectreal-platform/issues/1726)) ([7510316](https://github.com/Vectreal/vectreal-platform/commit/75103169aef9f765e6d65c4298d1d025beac9bee))
* **viewer:** a host raycasts the model on the viewer's bounds trees from @vctrl/viewer/raycast, and the canvas cursor has one owner ([#1700](https://github.com/Vectreal/vectreal-platform/issues/1700)) ([36dbf07](https://github.com/Vectreal/vectreal-platform/commit/36dbf07df1cc541d194e54edd29561e10554fa4a))
* **viewer:** a material variant switch fades from the frame it replaces ([#1764](https://github.com/Vectreal/vectreal-platform/issues/1764)) ([a41a6d0](https://github.com/Vectreal/vectreal-platform/commit/a41a6d0877602724b2ad91e09c2ad3af212659ea))
* **viewer:** a model's material variants are listed and switched by name from the viewer, the embed SDK and the scene settings ([#1722](https://github.com/Vectreal/vectreal-platform/issues/1722)) ([b5dd34c](https://github.com/Vectreal/vectreal-platform/commit/b5dd34c95928347ad8ae2823691dff36a8108bf9))
* **viewer:** each material variant leads with a swatch cropped from its own base color texture ([#1755](https://github.com/Vectreal/vectreal-platform/issues/1755)) ([6efa67b](https://github.com/Vectreal/vectreal-platform/commit/6efa67b6e613973d5631fbf1129194e61e2d443b))
* **viewer:** emit node_picked when a visitor clicks a part of the model ([#1653](https://github.com/Vectreal/vectreal-platform/issues/1653)) ([39de415](https://github.com/Vectreal/vectreal-platform/commit/39de4157cd9e3db017d66d3ddb68c5b8ec131e03))
* **viewer:** let hosts track a node or point on screen with occlusion ([#1654](https://github.com/Vectreal/vectreal-platform/issues/1654)) ([b54a77b](https://github.com/Vectreal/vectreal-platform/commit/b54a77beda5e790976ad50cb99ff162f993acc61))
* **viewer:** the bottom controls enter in turn, each with the camera switcher's entrance ([#1765](https://github.com/Vectreal/vectreal-platform/issues/1765)) ([43df17f](https://github.com/Vectreal/vectreal-platform/commit/43df17f8da98e8b5ead6b7e68d06e61bbb7fa629))
* **viewer:** zoom, turn and reset buttons at the right edge, for visitors who cannot drag or pinch ([#1766](https://github.com/Vectreal/vectreal-platform/issues/1766)) ([ba7d526](https://github.com/Vectreal/vectreal-platform/commit/ba7d526ef4e3f53c4369e5353a0b8e55c114b609))


### Bug Fixes

* **core,viewer:** the studio finish bakes honor a material's Cast and Receive shadow choices ([#1699](https://github.com/Vectreal/vectreal-platform/issues/1699)) ([f354c98](https://github.com/Vectreal/vectreal-platform/commit/f354c9851267b541330268137e72ac49c4d6cbb1))
* **publisher:** a camera keeps its framing when written in the phone frame, and Look through writes only a moved view ([#1753](https://github.com/Vectreal/vectreal-platform/issues/1753)) ([94cfa8e](https://github.com/Vectreal/vectreal-platform/commit/94cfa8ebae251b992b6a65525b239c9d50012156))
* **publisher:** every camera owns its lens, and one rule says when your view has its own ([#1749](https://github.com/Vectreal/vectreal-platform/issues/1749)) ([44e7183](https://github.com/Vectreal/vectreal-platform/commit/44e718300b3301965c639ffb7fffcf9e3a2d638c))
* **viewer:** a host can ask a still viewer to redraw after changing its model ([#1651](https://github.com/Vectreal/vectreal-platform/issues/1651)) ([87b0eff](https://github.com/Vectreal/vectreal-platform/commit/87b0effec311592f320ad305c0e162d779a4efec))
* **viewer:** a material variant is reported as the model on screen draws it, so a rendition without it no longer reports the loaded model's variant ([#1734](https://github.com/Vectreal/vectreal-platform/issues/1734)) ([70baae0](https://github.com/Vectreal/vectreal-platform/commit/70baae07f72eda7caff353de03ccd3f5ec9a8724))


### Performance Improvements

* **viewer:** build bounds trees in a per-frame time budget ([#1652](https://github.com/Vectreal/vectreal-platform/issues/1652)) ([f7fc6f1](https://github.com/Vectreal/vectreal-platform/commit/f7fc6f185d1783bae1b06e638601ad551408f1d6))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @vctrl/core bumped to 3.7.0

## [3.6.0](https://github.com/Vectreal/vectreal-platform/compare/viewer-v3.5.0...viewer-v3.6.0) (2026-12-05)


### Features

* **core:** each camera chooses how it fits a narrower screen ([#1638](https://github.com/Vectreal/vectreal-platform/issues/1638)) ([63641ad](https://github.com/Vectreal/vectreal-platform/commit/63641ad0ad438302ac791b2487b9e1bee98839ce))
* **publisher:** selecting a camera draws it in the scene instead of moving your view ([#1513](https://github.com/Vectreal/vectreal-platform/issues/1513)) ([0f327f7](https://github.com/Vectreal/vectreal-platform/commit/0f327f7262e091e6d5c852d0e3e525b0ce2ddf80))
* **publisher:** the editor draws the camera limit being set, with a ghost camera at a dragged limit ([#1475](https://github.com/Vectreal/vectreal-platform/issues/1475)) ([0af8d27](https://github.com/Vectreal/vectreal-platform/commit/0af8d273cbfd388a47416eca408a228d379dae9c))
* **viewer:** a dragged handle draws its property's guide whole and leaves a ghost where it started ([#1574](https://github.com/Vectreal/vectreal-platform/issues/1574)) ([85849e6](https://github.com/Vectreal/vectreal-platform/commit/85849e692742c41378d5a01d93d24117dca5d965))
* **viewer:** a light balloon in the scene moves each studio light and turns them all ([#1557](https://github.com/Vectreal/vectreal-platform/issues/1557)) ([d6291f0](https://github.com/Vectreal/vectreal-platform/commit/d6291f0a431f9a535108756ebeac6a1e1fe262b1))
* **viewer:** a local light's handles move it on the orbit sphere around the model ([#1540](https://github.com/Vectreal/vectreal-platform/issues/1540)) ([49073a0](https://github.com/Vectreal/vectreal-platform/commit/49073a0af20cb114db5b482657377473a70a4353))
* **viewer:** a scene light can show its beam in the air ([#1584](https://github.com/Vectreal/vectreal-platform/issues/1584)) ([fd0f150](https://github.com/Vectreal/vectreal-platform/commit/fd0f150b2670e3e61d9c6a56195cdaa3e4b7474e))
* **viewer:** auto rotate and double-click focus are set per camera ([#1598](https://github.com/Vectreal/vectreal-platform/issues/1598)) ([ddb5f96](https://github.com/Vectreal/vectreal-platform/commit/ddb5f96a325caa67730469692edc4f521edc0e76))
* **viewer:** camera and light guides fade out from the thing they belong to ([#1565](https://github.com/Vectreal/vectreal-platform/issues/1565)) ([cd5929d](https://github.com/Vectreal/vectreal-platform/commit/cd5929de48a6e2ce5e40e5d51356526aa8ea3aa8))
* **viewer:** cameras inside the model widen the view on narrow screens instead of backing off ([#1628](https://github.com/Vectreal/vectreal-platform/issues/1628)) ([f2b03a5](https://github.com/Vectreal/vectreal-platform/commit/f2b03a5b5beef781824081c558a41643453936f3))
* **viewer:** drag a shown camera's body, orbit ring and distance handle in the scene ([#1538](https://github.com/Vectreal/vectreal-platform/issues/1538)) ([3be9601](https://github.com/Vectreal/vectreal-platform/commit/3be96012b6d04a09572b96c23e5b5ecc1aad689d))
* **viewer:** drag a shown camera's look-at point over the model in the scene ([#1539](https://github.com/Vectreal/vectreal-platform/issues/1539)) ([e87a652](https://github.com/Vectreal/vectreal-platform/commit/e87a6521b7c6dc6bc6d7183f097a18b966376d4b))
* **viewer:** each camera chooses whether visitors stay outside the model ([#1641](https://github.com/Vectreal/vectreal-platform/issues/1641)) ([01042de](https://github.com/Vectreal/vectreal-platform/commit/01042defac927891f88a6e6232958224083763d0))
* **viewer:** each camera in the scene is a pyramid shaped by its field of view ([#1578](https://github.com/Vectreal/vectreal-platform/issues/1578)) ([b2677bb](https://github.com/Vectreal/vectreal-platform/commit/b2677bb8eb50068454e676c3fce67369dc064694))
* **viewer:** every camera is drawn small while the Camera tool is open, and a click selects one ([#1559](https://github.com/Vectreal/vectreal-platform/issues/1559)) ([1a82a66](https://github.com/Vectreal/vectreal-platform/commit/1a82a66d40cddb4a4d68350b84945d33b94a91a1))
* **viewer:** every scene light is a square chip slid across the floor, with a drop line and a Height grip ([#1583](https://github.com/Vectreal/vectreal-platform/issues/1583)) ([fe84238](https://github.com/Vectreal/vectreal-platform/commit/fe84238e8e555eaaf6c9cd95998b205c822aa9d5))
* **viewer:** in-scene handles look like controls, and lines no longer take presses ([#1554](https://github.com/Vectreal/vectreal-platform/issues/1554)) ([a236347](https://github.com/Vectreal/vectreal-platform/commit/a2363473ca8f3e6e3e1db013fe43a274c0a6da4b))
* **viewer:** the camera in view holds a visitor to its own limits ([#1462](https://github.com/Vectreal/vectreal-platform/issues/1462)) ([d8058e5](https://github.com/Vectreal/vectreal-platform/commit/d8058e573af66bd17a749306aaf00d414464bba5))
* **viewer:** the embed poster and loading thumbnail load the thumbnail's sizes over its blurred placeholder ([#1512](https://github.com/Vectreal/vectreal-platform/issues/1512)) ([cf26421](https://github.com/Vectreal/vectreal-platform/commit/cf2642124924645ddad7085a3fefe3754df1ce7f))
* **viewer:** the first camera knob a browser sees says how to drag it, once ([#1552](https://github.com/Vectreal/vectreal-platform/issues/1552)) ([0306da4](https://github.com/Vectreal/vectreal-platform/commit/0306da4899a7969e9c61cf1f430e87ed77c22d52))
* **viewer:** the first-time hint is a quiet line on the lower edge, gone on the first interaction ([#1579](https://github.com/Vectreal/vectreal-platform/issues/1579)) ([e3aebdc](https://github.com/Vectreal/vectreal-platform/commit/e3aebdc66e993aab55278ed08b90b44b5b431a75))
* **viewer:** the first-time hints add a hand that turns the scene a little and back, once ([#1604](https://github.com/Vectreal/vectreal-platform/issues/1604)) ([590c9c3](https://github.com/Vectreal/vectreal-platform/commit/590c9c35cf53216ac863b6bdc239451d9fd7a4c4))
* **viewer:** the shown camera gets separate Turn and Height handles, with the free move on its body ([#1637](https://github.com/Vectreal/vectreal-platform/issues/1637)) ([0a6aea8](https://github.com/Vectreal/vectreal-platform/commit/0a6aea86636b8e5d9b47020d6c01f20e81d9337e))
* **viewer:** the shown camera's handles show the orbit sphere it moves on ([#1550](https://github.com/Vectreal/vectreal-platform/issues/1550)) ([ffc5b64](https://github.com/Vectreal/vectreal-platform/commit/ffc5b64d8dd7490446f5b91559ee6370f8fb5f75))
* **viewer:** the shown camera's knob shows no first-time hint, and nothing is stored for one ([#1627](https://github.com/Vectreal/vectreal-platform/issues/1627)) ([07574c6](https://github.com/Vectreal/vectreal-platform/commit/07574c62cdc34b9e7da12bd70b9d80b7b439cf63))
* **viewer:** the viewer draws a scene's local lights, Glow and Spot, without shadows ([#1510](https://github.com/Vectreal/vectreal-platform/issues/1510)) ([01593fc](https://github.com/Vectreal/vectreal-platform/commit/01593fcdeafcd9e1fe2b150cc77fead1e1c53b03))
* **viewer:** the viewer ships a three-free poster a host shows until a visitor asks for the scene ([#1473](https://github.com/Vectreal/vectreal-platform/issues/1473)) ([c5569f8](https://github.com/Vectreal/vectreal-platform/commit/c5569f84b0a21400721fe9692e8f14af408a2ad9))


### Bug Fixes

* **embed:** a click-to-load scene draws its thumbnail once, as the poster ([#1529](https://github.com/Vectreal/vectreal-platform/issues/1529)) ([0700940](https://github.com/Vectreal/vectreal-platform/commit/07009404ba41f5abe8f7205449d77f1b70ea7115))
* **publisher:** exiting Preview puts the editor view back where it was ([#1456](https://github.com/Vectreal/vectreal-platform/issues/1456)) ([21b6d09](https://github.com/Vectreal/vectreal-platform/commit/21b6d09b6c95612783c0f762dd4428557b39b4a8))
* **publisher:** the editor viewport moves freely and only Preview applies the published interaction ([#1455](https://github.com/Vectreal/vectreal-platform/issues/1455)) ([6d1ba17](https://github.com/Vectreal/vectreal-platform/commit/6d1ba1776455369a9c7fdd9678992c21ed32e3ba))
* **publisher:** the hint stays up in the Publisher while Hints is on ([#1612](https://github.com/Vectreal/vectreal-platform/issues/1612)) ([843d89e](https://github.com/Vectreal/vectreal-platform/commit/843d89e80ea72b432f372ed7e2240d68dd05b4a4))
* **publisher:** the publish panel lies over the canvas again, and the viewer's controls step in beside it ([#1611](https://github.com/Vectreal/vectreal-platform/issues/1611)) ([4372f2f](https://github.com/Vectreal/vectreal-platform/commit/4372f2f6077dd1fa495a152eee676da3aa366768))
* **publisher:** your view keeps its own 60° lens when it leaves a camera ([#1507](https://github.com/Vectreal/vectreal-platform/issues/1507)) ([a991a29](https://github.com/Vectreal/vectreal-platform/commit/a991a29a9f51fea766bba70db3fbbe6a31fba816))
* **viewer:** a camera with no pose of its own frames the model from level, never from below ([#1470](https://github.com/Vectreal/vectreal-platform/issues/1470)) ([62bb618](https://github.com/Vectreal/vectreal-platform/commit/62bb6181a12587630ac7809f98fc51c681ea0453))
* **viewer:** a host's zoom or pan switch leaves the other one as the camera set it ([#1480](https://github.com/Vectreal/vectreal-platform/issues/1480)) ([28b127c](https://github.com/Vectreal/vectreal-platform/commit/28b127cb276fbad8129987eaf4cda4104825170d))
* **viewer:** a lens edit to the camera in view keeps the view where it is ([#1452](https://github.com/Vectreal/vectreal-platform/issues/1452)) ([1bcc0d0](https://github.com/Vectreal/vectreal-platform/commit/1bcc0d05bc2b82da0cec014fb0a935f75a973fdb))
* **viewer:** a light that mounts while the ground bakes no longer drops the bake's samples ([#1599](https://github.com/Vectreal/vectreal-platform/issues/1599)) ([8f12420](https://github.com/Vectreal/vectreal-platform/commit/8f1242094ecbd6ac2860274f49a755a5b2091c82))
* **viewer:** a scene's thumbnail renders off-screen at 2560x1440 with antialiasing ([#1492](https://github.com/Vectreal/vectreal-platform/issues/1492)) ([654c059](https://github.com/Vectreal/vectreal-platform/commit/654c05941ed516e455167b08bf8aeacf1e5ee945))
* **viewer:** a thumbnail's bands stretch its own edge rows when the browser picked it from its sizes ([#1620](https://github.com/Vectreal/vectreal-platform/issues/1620)) ([f074c81](https://github.com/Vectreal/vectreal-platform/commit/f074c81ecf4f45d3e481e2e61dbe00fba1bb6717))
* **viewer:** a view put back keeps the narrow screens choice it was shown with ([#1643](https://github.com/Vectreal/vectreal-platform/issues/1643)) ([d56ea89](https://github.com/Vectreal/vectreal-platform/commit/d56ea892c1510f2bda3baada1d1d218eb3363eae))
* **viewer:** a visitor's move never takes the camera inside the model ([#1467](https://github.com/Vectreal/vectreal-platform/issues/1467)) ([9f1727b](https://github.com/Vectreal/vectreal-platform/commit/9f1727b999b75f5d30923c4c94bce363ae6a1202))
* **viewer:** adding a light in the editor no longer recompiles every material ([#1553](https://github.com/Vectreal/vectreal-platform/issues/1553)) ([4b43afe](https://github.com/Vectreal/vectreal-platform/commit/4b43afe5de5960a8e81c9ab6b906fd498ea6a2a7))
* **viewer:** require React 19, which the viewer's renderer already needs ([#1464](https://github.com/Vectreal/vectreal-platform/issues/1464)) ([2f74410](https://github.com/Vectreal/vectreal-platform/commit/2f7441066a6fb8874019faf7c8fd0d8fa00076e3))
* **viewer:** take @react-three/fiber from the host, so children share its Canvas ([#1465](https://github.com/Vectreal/vectreal-platform/issues/1465)) ([29ce8f0](https://github.com/Vectreal/vectreal-platform/commit/29ce8f05094f0dadfff82509921ebbc06a46dc1a))
* **viewer:** the Distance grip moves a camera or light along its line, following the pointer ([#1571](https://github.com/Vectreal/vectreal-platform/issues/1571)) ([7b7dc65](https://github.com/Vectreal/vectreal-platform/commit/7b7dc656a8aeeebf17aea385d300357a12d45ec4))
* **viewer:** the loading screen's blurred layers each keep a compositing layer of their own ([#1622](https://github.com/Vectreal/vectreal-platform/issues/1622)) ([667a7ba](https://github.com/Vectreal/vectreal-platform/commit/667a7bac7e6543daf7a55e9deed461b136f62c8e))
* **viewer:** the viewer anchors its own controls, whatever its host positions ([#1644](https://github.com/Vectreal/vectreal-platform/issues/1644)) ([9caf48b](https://github.com/Vectreal/vectreal-platform/commit/9caf48bfde72b3e30907d31b2a5e144ed75f7fd2))
* **viewer:** the viewer never sizes itself from its own canvas, so leaving full screen gives the host its size back ([#1615](https://github.com/Vectreal/vectreal-platform/issues/1615)) ([2b117a0](https://github.com/Vectreal/vectreal-platform/commit/2b117a0524659e910bf59fe0316df348ab1443d8))


### Performance Improvements

* **app:** lighting edits reach the scene every frame while a slider is dragged ([#1609](https://github.com/Vectreal/vectreal-platform/issues/1609)) ([77eae2e](https://github.com/Vectreal/vectreal-platform/commit/77eae2e24dd291ace189b5a644403ade52ad1dc5))
* **packages:** remove whitespace from the published ES output ([#1527](https://github.com/Vectreal/vectreal-platform/issues/1527)) ([cf6d32a](https://github.com/Vectreal/vectreal-platform/commit/cf6d32a6e580c18d94eec36ccb0f5706f53f3a6c))
* **viewer:** an environment switch keeps the current map on screen until the new one has loaded ([#1585](https://github.com/Vectreal/vectreal-platform/issues/1585)) ([ba64294](https://github.com/Vectreal/vectreal-platform/commit/ba64294ee2919c6843f285bc5e84cbe0812f45e6))
* **viewer:** load the light handle only for a host that lets the light move ([#1534](https://github.com/Vectreal/vectreal-platform/issues/1534)) ([fc95931](https://github.com/Vectreal/vectreal-platform/commit/fc9593160690114d5f8e5f43d637d8fb1d9419a9))
* **viewer:** moving frames draw at a lower resolution on a device that cannot keep pace ([#1610](https://github.com/Vectreal/vectreal-platform/issues/1610)) ([eda17e6](https://github.com/Vectreal/vectreal-platform/commit/eda17e65a00cf079b0f580a221af6258767a29d1))
* **viewer:** studio lights keep their slots in the editor, so switching one recompiles nothing ([#1580](https://github.com/Vectreal/vectreal-platform/issues/1580)) ([7456c20](https://github.com/Vectreal/vectreal-platform/commit/7456c208bc2cec69a313214c9dd90b9a660e4e80))
* **viewer:** the editor's guides keep their shader while they move ([#1603](https://github.com/Vectreal/vectreal-platform/issues/1603)) ([ed4ec30](https://github.com/Vectreal/vectreal-platform/commit/ed4ec30b4467250a9037224d4b0ab2b401772cd4))
* **viewer:** the ground bake settles in a third of the frames, with the same shadow ([#1592](https://github.com/Vectreal/vectreal-platform/issues/1592)) ([d142762](https://github.com/Vectreal/vectreal-platform/commit/d142762295d0e09f853ed084685bcd4552262af1))
* **viewer:** the ground shadow follows a lighting change instead of fading out and in ([#1605](https://github.com/Vectreal/vectreal-platform/issues/1605)) ([66c77a0](https://github.com/Vectreal/vectreal-platform/commit/66c77a0de3b23f293ec6247285233ee03fbf1c21))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @vctrl/core bumped to 3.6.0

## [3.5.0](https://github.com/Vectreal/vectreal-platform/compare/viewer-v3.4.0...viewer-v3.5.0) (2026-11-27)


### Features

* **embed:** Shopify section that tours a scene's cameras on scroll ([#1293](https://github.com/Vectreal/vectreal-platform/issues/1293)) ([45e3a4f](https://github.com/Vectreal/vectreal-platform/commit/45e3a4f5ec68e6a14cdf05d41248e65614d53992))
* load environment maps compressed as gain map JPEGs ([#1315](https://github.com/Vectreal/vectreal-platform/issues/1315)) ([619e7c6](https://github.com/Vectreal/vectreal-platform/commit/619e7c650c20813d4826b286c215db8be256e3b7))
* **viewer:** accessible name, keyboard orbit and zoom, still auto-rotate under reduced motion ([#1290](https://github.com/Vectreal/vectreal-platform/issues/1290)) ([0683046](https://github.com/Vectreal/vectreal-platform/commit/06830460e14d29766378ce571f9a7f1c152f426f))
* **viewer:** double-click or double-tap to focus ([#1292](https://github.com/Vectreal/vectreal-platform/issues/1292)) ([a5935a7](https://github.com/Vectreal/vectreal-platform/commit/a5935a7b89b325debd1645dd2d8e864b72b8fe3b))
* **viewer:** first-time interaction hint and How to move in the info popover ([#1309](https://github.com/Vectreal/vectreal-platform/issues/1309)) ([c6d36f7](https://github.com/Vectreal/vectreal-platform/commit/c6d36f7be4ec989cf08c468b3f4f7f1d81c37a7b))
* **viewer:** no bare stage when a scene scrolls back into view, and Unload when off-screen as a publish setting ([#1347](https://github.com/Vectreal/vectreal-platform/issues/1347)) ([0df7936](https://github.com/Vectreal/vectreal-platform/commit/0df7936b7a65ea25a1bcb9eff04401174f067851))
* **viewer:** one typed message catalog for the viewer's words, each language loaded only when shown ([#1348](https://github.com/Vectreal/vectreal-platform/issues/1348)) ([55eed3a](https://github.com/Vectreal/vectreal-platform/commit/55eed3a5151742cddfe56ac1524f017ec4846a9b))
* **viewer:** optional full screen button for published scenes ([#1291](https://github.com/Vectreal/vectreal-platform/issues/1291)) ([4795e89](https://github.com/Vectreal/vectreal-platform/commit/4795e8939d570f9f2087362481e5781b22c34f0c))
* **viewer:** tap to activate, chosen per scene in Publish &gt; Viewer ([#1344](https://github.com/Vectreal/vectreal-platform/issues/1344)) ([0c1e1f5](https://github.com/Vectreal/vectreal-platform/commit/0c1e1f5e7b4ae18e35d2177526454522c2c23add))
* **viewer:** the viewer shows and reports where a load is ([#1388](https://github.com/Vectreal/vectreal-platform/issues/1388)) ([e8a6127](https://github.com/Vectreal/vectreal-platform/commit/e8a6127bbaacb99e9a571a242acdc6f454055acd))


### Bug Fixes

* **publisher:** show the studio finish on an animated model while it rests ([#1410](https://github.com/Vectreal/vectreal-platform/issues/1410)) ([e710873](https://github.com/Vectreal/vectreal-platform/commit/e710873ec412c3c04ebab471e1f0eab37dcf69f4))
* **viewer:** the first visible frame waits for the ground's shadow ([#1445](https://github.com/Vectreal/vectreal-platform/issues/1445)) ([a7cba14](https://github.com/Vectreal/vectreal-platform/commit/a7cba14a7ce44022275beb7434f5e430bb64fd4d))
* **viewer:** the loader stays in the middle of the viewer while its code or canvas is on the way ([#1446](https://github.com/Vectreal/vectreal-platform/issues/1446)) ([7f8a131](https://github.com/Vectreal/vectreal-platform/commit/7f8a131db366d37a1057bde5b0f1f7f444a71585))
* **viewer:** the loading thumbnail never shows as a broken image ([#1346](https://github.com/Vectreal/vectreal-platform/issues/1346)) ([c8db8af](https://github.com/Vectreal/vectreal-platform/commit/c8db8af12912f116ce2240de706fa4b429d78308))


### Performance Improvements

* **embed:** no analytics on embeds, n8ao only for live AO, gzip script for environment maps ([#1294](https://github.com/Vectreal/vectreal-platform/issues/1294)) ([b4fdd1a](https://github.com/Vectreal/vectreal-platform/commit/b4fdd1ab4bcc2825149d97a71d564af7bb5288ae))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @vctrl/core bumped to 3.5.0

## [3.4.0](https://github.com/Vectreal/vectreal-platform/compare/viewer-v3.3.0...viewer-v3.4.0) (2026-11-04)


### Features

* **core:** add a scene-camera module holding the viewer's camera math ([#1246](https://github.com/Vectreal/vectreal-platform/issues/1246)) ([ba34185](https://github.com/Vectreal/vectreal-platform/commit/ba341851cb2498750f5b1637f93a33903b0394bb))
* **optimizer:** merge meshes that share a material into one draw ([#1257](https://github.com/Vectreal/vectreal-platform/issues/1257)) ([d25cde6](https://github.com/Vectreal/vectreal-platform/commit/d25cde63b76d55bffb782a0f422b409536306954))
* **viewer:** fly Smart between cameras when a scene sets no transition ([#1267](https://github.com/Vectreal/vectreal-platform/issues/1267)) ([fd456df](https://github.com/Vectreal/vectreal-platform/commit/fd456df3185736d11d61b36f5ea6e8fa8911c946))
* **viewer:** keep each camera's framed subject in view on any viewport ([#1255](https://github.com/Vectreal/vectreal-platform/issues/1255)) ([047d03d](https://github.com/Vectreal/vectreal-platform/commit/047d03d83caa99c7355e8d8994b242c9e5e7f93f))


### Bug Fixes

* **platform:** letterbox the viewer's loading thumbnail instead of cropping it ([#1275](https://github.com/Vectreal/vectreal-platform/issues/1275)) ([8ec5c26](https://github.com/Vectreal/vectreal-platform/commit/8ec5c26dda0b2a4ebd1d3055cb3f064643abe333))
* **viewer:** fill a contained loading thumbnail's bands with its own edges ([#1276](https://github.com/Vectreal/vectreal-platform/issues/1276)) ([a7c2b62](https://github.com/Vectreal/vectreal-platform/commit/a7c2b62259d34702ab288781d2758260cfa60af8))
* **viewer:** filter the live ground shadow linearly so a close-up does not draw it as square blocks ([#1263](https://github.com/Vectreal/vectreal-platform/issues/1263)) ([fb6b006](https://github.com/Vectreal/vectreal-platform/commit/fb6b0061cd40fba49109723850b92bd20327933f))
* **viewer:** frame scene thumbnails for their own aspect, as the viewer does ([#1274](https://github.com/Vectreal/vectreal-platform/issues/1274)) ([06baeb8](https://github.com/Vectreal/vectreal-platform/commit/06baeb8a7f736a10b9374855ddaf05b49791702e))
* **viewer:** keep a camera flight playing when the host follows camera_changed ([#1265](https://github.com/Vectreal/vectreal-platform/issues/1265)) ([f29ace3](https://github.com/Vectreal/vectreal-platform/commit/f29ace302ceb7c2766bec6c3e09a71838f67240b))
* **viewer:** keep stored shadow bakes and keep visitor surfaces off heavy live bakes ([#1250](https://github.com/Vectreal/vectreal-platform/issues/1250)) ([26c9e4a](https://github.com/Vectreal/vectreal-platform/commit/26c9e4a9d97f99b730ba61601d95179b3fe07364))
* **viewer:** recover from a lost WebGL context or say the scene could not be shown ([#1248](https://github.com/Vectreal/vectreal-platform/issues/1248)) ([1948045](https://github.com/Vectreal/vectreal-platform/commit/1948045eccdbbed26fbd79d4d1aec9e8dc3e20cf))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @vctrl/core bumped to 3.4.0

## [3.3.0](https://github.com/Vectreal/vectreal-platform/compare/viewer-v3.2.0...viewer-v3.3.0) (2026-11-01)


### Features

* **app:** render chrome-ball thumbnails for every lighting setup and map ([#1220](https://github.com/Vectreal/vectreal-platform/issues/1220)) ([ce50b5c](https://github.com/Vectreal/vectreal-platform/commit/ce50b5c3a5de0dca7291b87c3ec73d01d31f135d))
* **core:** bake ambient occlusion into a glTF document's own textures ([#1222](https://github.com/Vectreal/vectreal-platform/issues/1222)) ([80db24e](https://github.com/Vectreal/vectreal-platform/commit/80db24e373a95c8d4c163dbc0d724791c341a608))
* **core:** ship lighting setups placed on each map's measured lights ([#1219](https://github.com/Vectreal/vectreal-platform/issues/1219)) ([04b8be4](https://github.com/Vectreal/vectreal-platform/commit/04b8be4f1f0311ab1753fe8280d3ca8181f32e6d))
* **lighting:** bake the studio lights into a light map at publish ([#1225](https://github.com/Vectreal/vectreal-platform/issues/1225)) ([54f093c](https://github.com/Vectreal/vectreal-platform/commit/54f093c74423eadd6a98ac0c3d71dfd9ef48e0b6))
* **publisher:** draw the Turn globe from the orbit camera ([#1231](https://github.com/Vectreal/vectreal-platform/issues/1231)) ([5786bd3](https://github.com/Vectreal/vectreal-platform/commit/5786bd3aca4a293bcb2a4cd4ebc3e277248c853c))
* **publisher:** one Lighting tool replaces Environment and Shadows ([#1221](https://github.com/Vectreal/vectreal-platform/issues/1221)) ([d575394](https://github.com/Vectreal/vectreal-platform/commit/d575394c6d5ed92a8515f7206bf1bab4f296b1e0))
* **publisher:** turn the lighting with a yaw-only globe ([#1227](https://github.com/Vectreal/vectreal-platform/issues/1227)) ([d279aa8](https://github.com/Vectreal/vectreal-platform/commit/d279aa8777dd7d495beaaf721a47bb87e05a962e))
* **viewer:** draw scenes from lighting, with lights that light and shadow the model ([#1217](https://github.com/Vectreal/vectreal-platform/issues/1217)) ([9b187f9](https://github.com/Vectreal/vectreal-platform/commit/9b187f93f5688a1a163998281daa40edf1df3199))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @vctrl/core bumped to 3.3.0

## [3.2.0](https://github.com/Vectreal/vectreal-platform/compare/viewer-v3.1.0...viewer-v3.2.0) (2026-10-30)


### Miscellaneous Chores

* **viewer:** Synchronize vectreal-monorepo versions


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @vctrl/core bumped to 3.2.0

## [3.1.0](https://github.com/Vectreal/vectreal-platform/compare/viewer-v3.0.0...viewer-v3.1.0) (2026-10-27)


### Features

* **hotspots:** let a marker behind the model stay clickable ([#1202](https://github.com/Vectreal/vectreal-platform/issues/1202)) ([79de557](https://github.com/Vectreal/vectreal-platform/commit/79de55762967c8a77324efa272ebe97b02aa0e28))


### Bug Fixes

* **viewer:** fly between cameras continuously, aimed and model-aware ([#1201](https://github.com/Vectreal/vectreal-platform/issues/1201)) ([961a123](https://github.com/Vectreal/vectreal-platform/commit/961a123bf89b64c50d72fd29154e6a3aa8a7ad97))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @vctrl/core bumped to 3.1.0

## [3.0.0](https://github.com/Vectreal/vectreal-platform/compare/viewer-v2.1.0...viewer-v3.0.0) (2026-10-23)


### ⚠ BREAKING CHANGES

* **viewer:** @vctrl/viewer's stylesheet now ships only `vv:`-prefixed utilities. A stylesheet that overrides a viewer class must name the prefixed one (`.vctrl-viewer .h-full` becomes `.vctrl-viewer .vv\:h-full`), or pass the class through `className`, which now wins over the viewer's own. A page that relied on the viewer's stylesheet for unprefixed utilities on its own markup must generate them itself.

### Features

* **publisher:** animation tool for the clips a model carries ([#987](https://github.com/Vectreal/vectreal-platform/issues/987)) ([4b7425d](https://github.com/Vectreal/vectreal-platform/commit/4b7425de0ef97b61729c301f1c80e7813987e190))
* **publisher:** hold a hotspot's card open while its content is edited ([#1087](https://github.com/Vectreal/vectreal-platform/issues/1087)) ([be5b934](https://github.com/Vectreal/vectreal-platform/commit/be5b9344cfe93c3db5d04bb0694e431fe1a285e9))
* **publisher:** let authors hide the camera switcher from the Camera tool ([#1021](https://github.com/Vectreal/vectreal-platform/issues/1021)) ([11ca4e3](https://github.com/Vectreal/vectreal-platform/commit/11ca4e3546ca2465ec6dae481ca1ada0c4fea32c))
* **viewer:** draw a camera switcher when a scene has more than one camera ([#1019](https://github.com/Vectreal/vectreal-platform/issues/1019)) ([64f7925](https://github.com/Vectreal/vectreal-platform/commit/64f792523dc6681de697e93a5577d4baa81c315d))
* **viewer:** give scenes a stage for the shadow to land on ([#1000](https://github.com/Vectreal/vectreal-platform/issues/1000)) ([2a03d3b](https://github.com/Vectreal/vectreal-platform/commit/2a03d3b1098779676a70079809401145b2e83733))
* **viewer:** load a model from a URL with the src prop ([#1046](https://github.com/Vectreal/vectreal-platform/issues/1046)) ([a34a96f](https://github.com/Vectreal/vectreal-platform/commit/a34a96ffd2a2adf250dd157eb9fb51b49ebb61c4))
* **viewer:** play a hotspot's linked clip once on activation ([#1113](https://github.com/Vectreal/vectreal-platform/issues/1113)) ([14d16ca](https://github.com/Vectreal/vectreal-platform/commit/14d16ca9ecc09ecf04b7ca683d2d8b8e10063826))
* **viewer:** tell the host when the environment map falls back to the room ([#1114](https://github.com/Vectreal/vectreal-platform/issues/1114)) ([ac875ac](https://github.com/Vectreal/vectreal-platform/commit/ac875ac697b1de0c7dd581901130aa39adb3f6be))


### Bug Fixes

* five small catalogue fixes across the embed SDK, viewer and publisher ([#1024](https://github.com/Vectreal/vectreal-platform/issues/1024)) ([2ec80e9](https://github.com/Vectreal/vectreal-platform/commit/2ec80e960a83a9dc4730b7b746014ff586bb39b6))
* **packages:** publish declarations that resolve once installed ([#1111](https://github.com/Vectreal/vectreal-platform/issues/1111)) ([55e57a1](https://github.com/Vectreal/vectreal-platform/commit/55e57a127b4360aa0bd7ad196f75d299963a7726))
* **storybook:** stop injecting implicit actions into every on* prop ([#994](https://github.com/Vectreal/vectreal-platform/issues/994)) ([d83e393](https://github.com/Vectreal/vectreal-platform/commit/d83e393476a42aa7822d995acaa5b87533ddc6ea)), closes [#993](https://github.com/Vectreal/vectreal-platform/issues/993)
* **viewer:** fit the clip planes to the shadow ground and light handle ([#1001](https://github.com/Vectreal/vectreal-platform/issues/1001)) ([713918b](https://github.com/Vectreal/vectreal-platform/commit/713918b79f77676fe30ed003d92e0f9d5a34c64f))
* **viewer:** frame the model on first view, not the whole bounds group ([#998](https://github.com/Vectreal/vectreal-platform/issues/998)) ([cdd1620](https://github.com/Vectreal/vectreal-platform/commit/cdd1620850c8021d051a3cbea4590d510c88222c))
* **viewer:** isolate the viewer so its controls never draw over the host page ([#1165](https://github.com/Vectreal/vectreal-platform/issues/1165)) ([b11a2c6](https://github.com/Vectreal/vectreal-platform/commit/b11a2c61f1deabc0aa5bb17a3dd22fd2aadf9a72))
* **viewer:** keep the hotspot name label inside the canvas ([#1080](https://github.com/Vectreal/vectreal-platform/issues/1080)) ([0237ac1](https://github.com/Vectreal/vectreal-platform/commit/0237ac139dcafd68ac1e1e0bc720af1013395212))
* **viewer:** own the accumulative shadow bake ([#984](https://github.com/Vectreal/vectreal-platform/issues/984)) ([c6f83f7](https://github.com/Vectreal/vectreal-platform/commit/c6f83f7e5613ba2c0f5516d1d10b37d44162a342)), closes [#980](https://github.com/Vectreal/vectreal-platform/issues/980) [#983](https://github.com/Vectreal/vectreal-platform/issues/983)
* **viewer:** prefix the viewer's utilities so a host's classes win ([#1125](https://github.com/Vectreal/vectreal-platform/issues/1125)) ([ff6f722](https://github.com/Vectreal/vectreal-platform/commit/ff6f7229b56f5684831fc814bef30f785772694a))
* **viewer:** render a capture of a pose-less camera from where the scene opened ([#1057](https://github.com/Vectreal/vectreal-platform/issues/1057)) ([b02664d](https://github.com/Vectreal/vectreal-platform/commit/b02664d80edeb79930a3fee448b22f5cdb0b6b08))
* **viewer:** render a screenshot through its own camera, so a camera flight is never disturbed ([#1036](https://github.com/Vectreal/vectreal-platform/issues/1036)) ([c49a18c](https://github.com/Vectreal/vectreal-platform/commit/c49a18c0c7bc29870339aa35d4d3077ea2cde2ec))
* **viewer:** take the host's typeface instead of naming DM Sans ([#1115](https://github.com/Vectreal/vectreal-platform/issues/1115)) ([5357eaf](https://github.com/Vectreal/vectreal-platform/commit/5357eaf44af30f8ba2ba84543c85bd4660dac877))


### Performance Improvements

* **viewer:** test hotspot occlusion against per-geometry bounds trees ([#1184](https://github.com/Vectreal/vectreal-platform/issues/1184)) ([4158728](https://github.com/Vectreal/vectreal-platform/commit/415872880a8ad89ac7fae53c3619f841374754c8))
* **viewer:** warm the accumulate pass's history program with the scene ([#1112](https://github.com/Vectreal/vectreal-platform/issues/1112)) ([803051b](https://github.com/Vectreal/vectreal-platform/commit/803051beb142eaf97210e4a429940d15d4b3979c))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @vctrl/core bumped to 3.0.0

## [2.1.0](https://github.com/Vectreal/vectreal-platform/compare/viewer-v2.0.0...viewer-v2.1.0) (2026-10-10)


### Features

* **publisher:** hold to compare an optimization with its source ([#940](https://github.com/Vectreal/vectreal-platform/issues/940)) ([b7a4ab8](https://github.com/Vectreal/vectreal-platform/commit/b7a4ab86ec85ac56a0e93b18dfcc0595dd569478))
* **viewer:** a way out of a hotspot's camera for visitors and authors ([#942](https://github.com/Vectreal/vectreal-platform/issues/942)) ([a0119d2](https://github.com/Vectreal/vectreal-platform/commit/a0119d2bc641919475687bed48baf908719ff8da))


### Bug Fixes

* **embed:** no command is lost before the viewer can run it ([#924](https://github.com/Vectreal/vectreal-platform/issues/924)) ([c69a3b1](https://github.com/Vectreal/vectreal-platform/commit/c69a3b1b6a727387f62f9450dd14e5701d51189e))
* **viewer:** fly camera commands with the transition a host set ([#951](https://github.com/Vectreal/vectreal-platform/issues/951)) ([5199951](https://github.com/Vectreal/vectreal-platform/commit/51999515162b67592388b3bb3fe6712293f06f09))
* **viewer:** keep the camera still when an optimization swaps the model ([#928](https://github.com/Vectreal/vectreal-platform/issues/928)) ([3185d1d](https://github.com/Vectreal/vectreal-platform/commit/3185d1df46b1d9c6372cacb6d2f8bf43847b6b68))
* **viewer:** keep the viewer's stylesheet from overriding the host page ([#953](https://github.com/Vectreal/vectreal-platform/issues/953)) ([0c6d910](https://github.com/Vectreal/vectreal-platform/commit/0c6d910b343a1a55f9d741f73d8629b47f37f789))
* **viewer:** light the scene from a local room when its environment map fails to load ([#956](https://github.com/Vectreal/vectreal-platform/issues/956)) ([c1d60a5](https://github.com/Vectreal/vectreal-platform/commit/c1d60a5ae195c5f856b9aaf9d74922f2e6cf62b1))


### Performance Improvements

* **embed:** remove the load freeze and move scene delivery work to publish time and the edge ([#941](https://github.com/Vectreal/vectreal-platform/issues/941)) ([46a9f1a](https://github.com/Vectreal/vectreal-platform/commit/46a9f1a5c026367139ab286fdccdf2ff9b3b4905))
* **viewer:** build the environment's PMREM while the model downloads ([#943](https://github.com/Vectreal/vectreal-platform/issues/943)) ([af7863a](https://github.com/Vectreal/vectreal-platform/commit/af7863a23342da12d0bf33cf25357dae1abc9c3c))
* **viewer:** measure a model once and derive every figure from it ([#948](https://github.com/Vectreal/vectreal-platform/issues/948)) ([8b5b9ab](https://github.com/Vectreal/vectreal-platform/commit/8b5b9abdf37021703437c71a596cef0c4a9425ab))


### Dependencies

* The following workspace dependencies were updated
  * devDependencies
    * @vctrl/core bumped to 2.1.0

## [2.0.0](https://github.com/Vectreal/vectreal-platform/compare/viewer-v1.0.0...viewer-v2.0.0) (2026-10-02)


### ⚠ BREAKING CHANGES

* **viewer:** supersample at rest and stop drawing once converged ([#920](https://github.com/Vectreal/vectreal-platform/issues/920))
* @vctrl/core, @vctrl/hooks, @vctrl/viewer and @vctrl/embed ship ES modules only. The .cjs files and the "require" export condition are removed; bundlers and import are unaffected. CommonJS callers need Node.js 20.19 / 22.12 or later, where require() loads ES modules, or a dynamic import(). Import through the package entry points: hooks and core no longer ship *.es.js file names. The embed script-tag file is now an IIFE with the same VectrealEmbed global and the same URL.

### Features

* ship [@vctrl](https://github.com/vctrl) packages as ESM only ([#915](https://github.com/Vectreal/vectreal-platform/issues/915)) ([debe4b0](https://github.com/Vectreal/vectreal-platform/commit/debe4b08b8426e5151f19f03a0135d4a9493a8e4))
* **viewer:** supersample at rest and stop drawing once converged ([#920](https://github.com/Vectreal/vectreal-platform/issues/920)) ([cf8c528](https://github.com/Vectreal/vectreal-platform/commit/cf8c52850f6c34a7c5dfb59862b6acddba3c674b))


### Bug Fixes

* **viewer:** externalize every import of a declared dependency ([#919](https://github.com/Vectreal/vectreal-platform/issues/919)) ([3385845](https://github.com/Vectreal/vectreal-platform/commit/33858459692e2bd25ea7dc8befae2479fcba9675))
* **viewer:** frame a newly loaded model before its first view is read ([#917](https://github.com/Vectreal/vectreal-platform/issues/917)) ([12a79de](https://github.com/Vectreal/vectreal-platform/commit/12a79def1d6b81145c7a4824a5face0f29850324))


### Dependencies

* The following workspace dependencies were updated
  * devDependencies
    * @vctrl/core bumped to 2.0.0

## [1.0.0](https://github.com/Vectreal/vectreal-platform/compare/viewer-v0.25.1...viewer-v1.0.0) (2026-09-25)


### ⚠ BREAKING CHANGES

* **embed:** `InfoPopoverVectrealFooter` is no longer exported from `@vctrl/viewer`. The info-popover primitives now carry no branding of their own, so a consumer importing it must delete the import and supply their own footer if they want one. The Vectreal mark on hosted embeds is rendered by the platform instead, and is gated on the scene owner's plan.
* **publisher:** `@vctrl/core` removes `GridProps`, `ShadowType`, `ShadowTypePropBase`, `ContactShadowProps`, `AccumulativeShadowsProps`, `ExportOptions`, `ExportModelOptions`, `ModifiedTextureResources` and `OptimizationStats.nodes`; `exportThreeJSGLB` takes only the object; `optimizeAll` compresses textures unless `textures: false`. `@vctrl/viewer` removes the `gridOptions` prop, `SceneGrid` and `defaultGridOptions`, and renames `defaultShadowOptions` to `defaultShadowsOptions`. `@vctrl/hooks` replaces `load(files)`, `loadFromData` and `loadFromServer` with a single `load(source)`, replaces `isFileLoading` with a `status` union, and removes the `on`/`off` event bus along with `EventTypes`, `EventHandler`, `LoadData`, `SceneLoadOptions` and `SceneDataLoadOptions`.

### Features

* **embed:** author-controlled info popover, plan-gated Vectreal mark ([#828](https://github.com/Vectreal/vectreal-platform/issues/828)) ([d557acb](https://github.com/Vectreal/vectreal-platform/commit/d557acb55ae04f878ee30838052accb3b76767e1))
* **hotspots:** let a hotspot say something ([#831](https://github.com/Vectreal/vectreal-platform/issues/831)) ([d4c9b3d](https://github.com/Vectreal/vectreal-platform/commit/d4c9b3d1d38d3cdd6e2e268b5e9732d3ad7b2970))
* **publisher:** point a hotspot's camera at its hotspot, and keep it pointed there ([#771](https://github.com/Vectreal/vectreal-platform/issues/771)) ([c36077c](https://github.com/Vectreal/vectreal-platform/commit/c36077c8201046df5fdb48d3082c7afcb2a1c806))
* **viewer:** give hotspots one renderer, and wire it to every surface ([#764](https://github.com/Vectreal/vectreal-platform/issues/764)) ([dc17722](https://github.com/Vectreal/vectreal-platform/commit/dc1772291aab666c396b165667fdafce2f1ee409))
* **viewer:** play glTF animation clips ([11ff088](https://github.com/Vectreal/vectreal-platform/commit/11ff0880eb32ef0bda03196fe74de4955452d2f1))
* **viewer:** render scene hotspots ([#755](https://github.com/Vectreal/vectreal-platform/issues/755)) ([64eebc1](https://github.com/Vectreal/vectreal-platform/commit/64eebc114220b92331603e2ac758aa3026735adb))


### Bug Fixes

* **animation:** close correctness gaps found in review ([715971d](https://github.com/Vectreal/vectreal-platform/commit/715971d27727cef07c04d6eeca4c7bbddfae7eb0))
* **build:** make the package typecheck gates actually compile something ([#723](https://github.com/Vectreal/vectreal-platform/issues/723)) ([38c6487](https://github.com/Vectreal/vectreal-platform/commit/38c64879a00c1774df970effa09cff38396233ec))
* **publisher:** move hotspots with the model when normalization rescales it ([#818](https://github.com/Vectreal/vectreal-platform/issues/818)) ([6f4d01c](https://github.com/Vectreal/vectreal-platform/commit/6f4d01c5a3ff7f091ee7afbbb8434d10403fede1))
* **publisher:** one answer to which scene is open ([cbcc863](https://github.com/Vectreal/vectreal-platform/commit/cbcc8632e8137e9aba446293367d6d90f1796146))
* **publisher:** rebuild the hotspot panel on the shell's own surfaces ([#759](https://github.com/Vectreal/vectreal-platform/issues/759)) ([1bfcff9](https://github.com/Vectreal/vectreal-platform/commit/1bfcff9875b3d74fd531d7713854a9938821c6eb))
* **viewer:** make the publisher canvas tell the truth about a marker ([#832](https://github.com/Vectreal/vectreal-platform/issues/832)) ([9bd1da6](https://github.com/Vectreal/vectreal-platform/commit/9bd1da6aa07aca5cdcece353abd9d90c8fac27fb))
* **viewer:** measure the hotspot occlusion slack against the model ([#819](https://github.com/Vectreal/vectreal-platform/issues/819)) ([787d0b6](https://github.com/Vectreal/vectreal-platform/commit/787d0b695c265f295af1fa3e9dab501f77dd163f))
* **viewer:** stop a camera snapping mid-flight to a viewpoint it was already flying to ([#769](https://github.com/Vectreal/vectreal-platform/issues/769)) ([c72d3e4](https://github.com/Vectreal/vectreal-platform/commit/c72d3e45fd30891ac8dcc6367d77852309ec2842))


### Dependencies

* The following workspace dependencies were updated
  * devDependencies
    * @vctrl/core bumped to 1.0.0

## [0.25.1](https://github.com/Vectreal/vectreal-platform/compare/viewer-v0.25.0...viewer-v0.25.1) (2026-08-08)


### Miscellaneous Chores

* **viewer:** Synchronize vectreal-monorepo versions


### Dependencies

* The following workspace dependencies were updated
  * devDependencies
    * @vctrl/core bumped to 0.25.1

## [0.25.0](https://github.com/Vectreal/vectreal-platform/compare/viewer-v0.24.1...viewer-v0.25.0) (2026-08-04)


### Bug Fixes

* **packages:** match repository.url org casing for npm provenance ([455caa9](https://github.com/Vectreal/vectreal-platform/commit/455caa927ff7a668ea2b6af6a633d9057d69f203))
* **packages:** match repository.url org casing for npm provenance ([7289fdc](https://github.com/Vectreal/vectreal-platform/commit/7289fdcbc5678588acccaf5b650d62a4d70a7e10))


### Dependencies

* The following workspace dependencies were updated
  * devDependencies
    * @vctrl/core bumped to 0.25.0

## [0.24.1](https://github.com/Vectreal/vectreal-platform/compare/viewer-v0.24.0...viewer-v0.24.1) (2026-08-02)


### Bug Fixes

* **ci:** resolve workspace protocol at publish time and publish via OIDC ([07e4b62](https://github.com/Vectreal/vectreal-platform/commit/07e4b628be16b61f3ddea9c91cc36c052d60bc8f))
* **ci:** resolve workspace protocol at publish time and publish via OIDC ([03b9305](https://github.com/Vectreal/vectreal-platform/commit/03b9305719b1cf67548f62730493ca6e3a84c823))


### Dependencies

* The following workspace dependencies were updated
  * devDependencies
    * @vctrl/core bumped to 0.24.1

## [0.24.0](https://github.com/Vectreal/vectreal-platform/compare/viewer-v0.23.0...viewer-v0.24.0) (2026-08-01)


### Features

* **viewer:** make the loading thumbnail stylable ([#659](https://github.com/Vectreal/vectreal-platform/issues/659)) ([77c1175](https://github.com/Vectreal/vectreal-platform/commit/77c11753134623fc7c1b49bd046a87e865c63b5b))


### Bug Fixes

* **ui:** stop the viewer overwriting the host's corner radii ([#667](https://github.com/Vectreal/vectreal-platform/issues/667)) ([a90b2c3](https://github.com/Vectreal/vectreal-platform/commit/a90b2c354880dd7ef039b644b60ce14cbb5f5f18))
* **viewer:** shadows ignore model normalization ([#656](https://github.com/Vectreal/vectreal-platform/issues/656)) ([de25c09](https://github.com/Vectreal/vectreal-platform/commit/de25c09380050dcbcca3b8651ebd1f1e671866da))
* **viewer:** solve auto-fit framing analytically ([#651](https://github.com/Vectreal/vectreal-platform/issues/651)) ([bb41945](https://github.com/Vectreal/vectreal-platform/commit/bb41945fc543a7effd34b01498dc873daaaeb5db))


### Dependencies

* The following workspace dependencies were updated
  * devDependencies
    * @vctrl/core bumped to 0.24.0

## [0.23.0](https://github.com/Vectreal/vectreal-platform/compare/viewer-v0.22.0...viewer-v0.23.0) (2026-07-03)


### Miscellaneous Chores

* **viewer:** Synchronize vectreal-monorepo versions


### Dependencies

* The following workspace dependencies were updated
  * devDependencies
    * @vctrl/core bumped to 0.23.0

## [0.22.0](https://github.com/Vectreal/vectreal-platform/compare/viewer-v0.21.0...viewer-v0.22.0) (2026-07-01)


### Features

* enhance @vctrl/core documentation and improve package structure ([f74b8c8](https://github.com/Vectreal/vectreal-platform/commit/f74b8c881b0dad4ef35da0013492adfd5bde0ed9))
* enhance @vctrl/core documentation and improve package structure ([6599388](https://github.com/Vectreal/vectreal-platform/commit/65993883139d8fb0ab52839b14068276f482642a))
* enhance mock shop embed client and section with improved UI elements and interactions ([#529](https://github.com/Vectreal/vectreal-platform/issues/529)) ([0a9a780](https://github.com/Vectreal/vectreal-platform/commit/0a9a780bb7e593049a2cf0c835adc6a093c54ad1))
* enhance model size normalization UX and integrate raw diagonal computation ([cf9f6c2](https://github.com/Vectreal/vectreal-platform/commit/cf9f6c2d99cafa0a26447da416ad3c3789428ed0))
* enhance model size normalization UX and integrate raw diagonal computation ([cb68f83](https://github.com/Vectreal/vectreal-platform/commit/cb68f83298c260f7fb441434047671f5dbdcd8dd))
* Implement shadow bake persistence and garbage collection ([003f962](https://github.com/Vectreal/vectreal-platform/commit/003f962bcaf773fe58015412536fd5eb9b8c3f68))
* **viewer:** add accumulative shadow baking features and related components ([08427b6](https://github.com/Vectreal/vectreal-platform/commit/08427b6f4ea0e9ae2ea8849de2f0dd8627b0af07))
* **viewer:** add accumulative shadow baking features and related components ([17d14c5](https://github.com/Vectreal/vectreal-platform/commit/17d14c55aff0b1b1d825ec5c56388e18c8334858))
* **viewer:** add NormalizationOptions scale wrapper to SceneModel ([b0ed884](https://github.com/Vectreal/vectreal-platform/commit/b0ed8844cdc40528fb88731ce197d1891651c2ba))
* **viewer:** expose normalizationOptions prop on VectrealViewer ([0668b17](https://github.com/Vectreal/vectreal-platform/commit/0668b17a9857f122324ac657b482bd5569ed9e2f))
* **viewer:** refit camera when normalization is toggled ([573699f](https://github.com/Vectreal/vectreal-platform/commit/573699fe0a32616e6752187dd66b238da37be9d5))


### Bug Fixes

* re-sync camera on page visibility change to prevent drift ([78b95e5](https://github.com/Vectreal/vectreal-platform/commit/78b95e5b7a98907eef191434c24986b2e4b5cb5e))
* re-sync camera on page visibility change to prevent drift ([c665729](https://github.com/Vectreal/vectreal-platform/commit/c6657295b82bcfae1249d7156bbbc6deba45f151))
* **viewer:** correct shadow defaults, rendering, and control lag ([6e7d112](https://github.com/Vectreal/vectreal-platform/commit/6e7d11208d4968743259f7dc59335e8e51abdd2f))
* **viewer:** dynamic camera near/far and button-exclusive camera persistence ([5718df0](https://github.com/Vectreal/vectreal-platform/commit/5718df01766c1254d8f6e25cbc9020801a3bd072))
* **viewer:** dynamic camera near/far and button-exclusive camera persistence ([ba77456](https://github.com/Vectreal/vectreal-platform/commit/ba7745694642a18e0530214d6cc9bb520df2913f))
* **viewer:** fix shadow RT accumulation, accumulative rendering, and control lag ([219e4a6](https://github.com/Vectreal/vectreal-platform/commit/219e4a6c65aafac39160098dadf1a69c427793c2))
* **viewer:** switch AccumulativeShadows to temporal=true ([6e7a83c](https://github.com/Vectreal/vectreal-platform/commit/6e7a83c8eb2eddd9f3d16eb08fc9530cfba8ad98))


### Dependencies

* The following workspace dependencies were updated
  * devDependencies
    * @vctrl/core bumped to 0.22.0

## [0.21.0](https://github.com/Vectreal/vectreal-platform/compare/viewer-v0.20.0...viewer-v0.21.0) (2026-05-21)


### Features

* implement camera system improvements and enhance bounds handling ([#511](https://github.com/Vectreal/vectreal-platform/issues/511)) ([15e0789](https://github.com/Vectreal/vectreal-platform/commit/15e078911bca650528d162d5b224f3d289ffbaef))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @vctrl/core bumped to 0.21.0

## [0.20.0](https://github.com/Vectreal/vectreal-platform/compare/viewer-v0.19.0...viewer-v0.20.0) (2026-05-12)


### Miscellaneous Chores

* **viewer:** Synchronize vectreal-monorepo versions


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @vctrl/core bumped to 0.20.0

## [0.19.0](https://github.com/Vectreal/vectreal-platform/compare/viewer-v0.18.0...viewer-v0.19.0) (2026-05-10)


### Miscellaneous Chores

* **viewer:** Synchronize vectreal-monorepo versions


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @vctrl/core bumped to 0.19.0

## [0.18.0](https://github.com/Vectreal/vectreal-platform/compare/viewer-v0.17.0...viewer-v0.18.0) (2026-04-30)


### Features

* add camera transition and snapshot functionality ([#435](https://github.com/Vectreal/vectreal-platform/issues/435)) ([da2de12](https://github.com/Vectreal/vectreal-platform/commit/da2de12c51376877b1cbf6e87066383024aff78a))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @vctrl/core bumped to 0.18.0

## [0.17.0](https://github.com/Vectreal/vectreal-platform/compare/viewer-v0.16.2...viewer-v0.17.0) (2026-04-13)


### Miscellaneous Chores

* **viewer:** Synchronize vectreal-monorepo versions


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @vctrl/core bumped to 0.17.0

## [0.16.2](https://github.com/Vectreal/vectreal-platform/compare/viewer-v0.16.1...viewer-v0.16.2) (2026-04-12)


### Bug Fixes

* set frameloop to always for consistent rendering in VectrealViewer ([#396](https://github.com/Vectreal/vectreal-platform/issues/396)) ([53475a4](https://github.com/Vectreal/vectreal-platform/commit/53475a4263706d80db8a3b75957f56d7342f8052))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @vctrl/core bumped to 0.16.2

## [0.16.1](https://github.com/Vectreal/vectreal-platform/compare/viewer-v0.16.0...viewer-v0.16.1) (2026-04-11)


### Bug Fixes

* correct output reference for root release creation in CI workflow ([#390](https://github.com/Vectreal/vectreal-platform/issues/390)) ([22b9179](https://github.com/Vectreal/vectreal-platform/commit/22b91796a710b744affbf1aa9f0ab8138652a2eb))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @vctrl/core bumped to 0.16.1

## [0.16.0](https://github.com/Vectreal/vectreal-platform/compare/viewer-v0.15.0...viewer-v0.16.0) (2026-04-11)


### Features

* refactor publisher sidebar components and enhance post-processing options ([#387](https://github.com/Vectreal/vectreal-platform/issues/387)) ([d79a062](https://github.com/Vectreal/vectreal-platform/commit/d79a062f7fd83b3cd34ec579415eb3484438f331))
* refactor publisher sidebar components and enhance post-processing options ([#388](https://github.com/Vectreal/vectreal-platform/issues/388)) ([620e17a](https://github.com/Vectreal/vectreal-platform/commit/620e17a53281721afcbf913c0604471abc317435))
* remove ground configuration and related components from environ… ([#386](https://github.com/Vectreal/vectreal-platform/issues/386)) ([55f65ad](https://github.com/Vectreal/vectreal-platform/commit/55f65ad9230be108e85fc3c3b717821674f3f16b))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @vctrl/core bumped to 0.16.0

## [0.15.0](https://github.com/Vectreal/vectreal-platform/compare/viewer-v0.14.0...viewer-v0.15.0) (2026-04-08)


### Features

* Add authentication callback route for handling OAuth code exchange ([64bd29c](https://github.com/Vectreal/vectreal-platform/commit/64bd29cc0ad178ddf4057e6b5da7fde5a2af504a))
* Add camera controls settings panel and enhance shadow settings configuration ([b552f6e](https://github.com/Vectreal/vectreal-platform/commit/b552f6ebc5f0cf552b5265d90cf3e850be56d8f2))
* Add Google logo SVG asset ([64bd29c](https://github.com/Vectreal/vectreal-platform/commit/64bd29cc0ad178ddf4057e6b5da7fde5a2af504a))
* Add GridBg component and integrate it into the HomePage; enhance scene bounds and camera options in VectrealViewer ([8c1dc8d](https://github.com/Vectreal/vectreal-platform/commit/8c1dc8da997b774314e83468fe7cf6248baada84))
* add organization management features and written confirmation modal ([#341](https://github.com/Vectreal/vectreal-platform/issues/341)) ([15366a6](https://github.com/Vectreal/vectreal-platform/commit/15366a61cae778d5821ed6e39aec96ae36f4d004))
* add platform app ([5a42716](https://github.com/Vectreal/vectreal-platform/commit/5a427161eb1757187ced8f4e590abe373fb131ea))
* add privacy policy and terms of service pages; implement global and MDX styles ([38022e6](https://github.com/Vectreal/vectreal-platform/commit/38022e6be2f392bf47f937dfbd0e3e169bf528ab))
* Add publisher buttons for 3D model processing ([64bd29c](https://github.com/Vectreal/vectreal-platform/commit/64bd29cc0ad178ddf4057e6b5da7fde5a2af504a))
* add scene thumbnail capture and loading thumbnail support in viewer ([5f97695](https://github.com/Vectreal/vectreal-platform/commit/5f9769547a96fc60c62dfbc497baa25747d1ff45))
* add scene thumbnail capture and loading thumbnail support in viewer ([c295065](https://github.com/Vectreal/vectreal-platform/commit/c2950657ea8fcf137afeb1913ca5510019ab19e8))
* Add social sign-in route for Google and GitHub authentication ([64bd29c](https://github.com/Vectreal/vectreal-platform/commit/64bd29cc0ad178ddf4057e6b5da7fde5a2af504a))
* add type-check step to CI workflow and enhance project configuration ([a41b2d0](https://github.com/Vectreal/vectreal-platform/commit/a41b2d05c41531df6f4791584aa729fe53d17082))
* add UI components ([5a42716](https://github.com/Vectreal/vectreal-platform/commit/5a427161eb1757187ced8f4e590abe373fb131ea))
* add various asset files including icons, manifest, and browser config for improved web app support ([a53bc24](https://github.com/Vectreal/vectreal-platform/commit/a53bc2417c05626b25ffbfbc338bf824b5c62981))
* Create a basic dashboard page component ([64bd29c](https://github.com/Vectreal/vectreal-platform/commit/64bd29cc0ad178ddf4057e6b5da7fde5a2af504a))
* Create logout route to handle user sign-out ([64bd29c](https://github.com/Vectreal/vectreal-platform/commit/64bd29cc0ad178ddf4057e6b5da7fde5a2af504a))
* Create sign-in layout with social login options ([64bd29c](https://github.com/Vectreal/vectreal-platform/commit/64bd29cc0ad178ddf4057e6b5da7fde5a2af504a))
* Create sign-up page with username, email, and password registration ([64bd29c](https://github.com/Vectreal/vectreal-platform/commit/64bd29cc0ad178ddf4057e6b5da7fde5a2af504a))
* Create Supabase client for server-side requests ([64bd29c](https://github.com/Vectreal/vectreal-platform/commit/64bd29cc0ad178ddf4057e6b5da7fde5a2af504a))
* enhance camera configuration and management across scene components ([fd218e6](https://github.com/Vectreal/vectreal-platform/commit/fd218e69bf476dd2011bba94f81f98a1b2ae51ff))
* enhance CI/CD workflows with quality gate and build steps ([b5ad615](https://github.com/Vectreal/vectreal-platform/commit/b5ad6156cb051d9b623f98a2b6ca589dbf5a89f2))
* enhance CI/CD workflows with quality gate and build steps ([1b7030b](https://github.com/Vectreal/vectreal-platform/commit/1b7030be629b5bffdf5a95ae05893950f76fac68))
* Enhance environment settings panel with environment configuration and sliders ([2393a51](https://github.com/Vectreal/vectreal-platform/commit/2393a518149b87f232cf7c5d083e6f86f8b089b5))
* enhance InfoPopover and Overlay components with new stories and improved styles ([e34163a](https://github.com/Vectreal/vectreal-platform/commit/e34163a33ebb0a3fe1dd0bfc818316f168b2c94d))
* enhance shared components and utils, add mobile navigation for docs ([b424033](https://github.com/Vectreal/vectreal-platform/commit/b4240331d005009a424be6058fe4db152775b950))
* enhance viewer loading and model handling with improved state m… ([7ce3e42](https://github.com/Vectreal/vectreal-platform/commit/7ce3e42c6282fa479a5bbb6d64d3c8a00d36507f))
* enhance viewer loading and model handling with improved state management and transitions ([00871ee](https://github.com/Vectreal/vectreal-platform/commit/00871ee4da9c5efbef6b8d18d139c1c0904696f5))
* enhance viewer loading and model handling with improved state management and transitions ([8ef422d](https://github.com/Vectreal/vectreal-platform/commit/8ef422df7fe2092873856428f34a2ee8db6983e0))
* first-run onboarding wizard + /docs site with Edit on GitHub ([15c48d9](https://github.com/Vectreal/vectreal-platform/commit/15c48d94eec13df39ee2077745e6e8f3d2aaa3e4))
* Implement advanced and basic optimization panels with toggle settings ([8e0bad2](https://github.com/Vectreal/vectreal-platform/commit/8e0bad2eeefd9a97dd61603518645c91bf2dc0bd))
* Implement authentication layout with user redirection ([64bd29c](https://github.com/Vectreal/vectreal-platform/commit/64bd29cc0ad178ddf4057e6b5da7fde5a2af504a))
* Implement email OTP confirmation route for user sign-up ([64bd29c](https://github.com/Vectreal/vectreal-platform/commit/64bd29cc0ad178ddf4057e6b5da7fde5a2af504a))
* Implement hook for capturing scene screenshots in 3D environment ([64bd29c](https://github.com/Vectreal/vectreal-platform/commit/64bd29cc0ad178ddf4057e6b5da7fde5a2af504a))
* Implement scene saving ([d292e95](https://github.com/Vectreal/vectreal-platform/commit/d292e9506efec4e3e2b3ba21c7fd0e46b1c9aeda))
* Implement sign-in page with email and password authentication ([64bd29c](https://github.com/Vectreal/vectreal-platform/commit/64bd29cc0ad178ddf4057e6b5da7fde5a2af504a))
* Implement theme session management with cookie storage ([64bd29c](https://github.com/Vectreal/vectreal-platform/commit/64bd29cc0ad178ddf4057e6b5da7fde5a2af504a))
* implement utility functions for API responses and styling ([5a42716](https://github.com/Vectreal/vectreal-platform/commit/5a427161eb1757187ced8f4e590abe373fb131ea))
* **packages/viewer:** add info popover to display additional info ([5547fb1](https://github.com/Vectreal/vectreal-platform/commit/5547fb1934f08f3ee2fc907e975c77006a176f36))
* **packages/viewer:** enhance Storybook configuration with deep controls and auto-generated documentation ([7df00eb](https://github.com/Vectreal/vectreal-platform/commit/7df00eb30a83c747109b79c5234f6a17791946d1))
* **packages/viewer:** update peer dependencies, add Storybook configuration, implement robust styling and remove postcss config files ([df8359a](https://github.com/Vectreal/vectreal-platform/commit/df8359a4824d265282634267683e8e4b007f423d))
* Refactor and enhance publisher settings components ([2a1eb68](https://github.com/Vectreal/vectreal-platform/commit/2a1eb687e157637d346a89f9ae97333e7265efcc))
* Refactor publisher layout and sidebar components ([2c43273](https://github.com/Vectreal/vectreal-platform/commit/2c43273b239a5d3f60de1d6b79cc417bea8154bf))
* Remove official-website in favor of vectreal-platform app ([e805770](https://github.com/Vectreal/vectreal-platform/commit/e805770e672100cb5c026e55f914587d543c3a27))
* Remove official-website in favor of vectreal-platform app ([#198](https://github.com/Vectreal/vectreal-platform/issues/198)) ([3c1019e](https://github.com/Vectreal/vectreal-platform/commit/3c1019ea1950ce1c99247c957e983078b563ce80))
* replace LoadingSpinner with CenteredSpinner in HeroScene and Model components ([678a20e](https://github.com/Vectreal/vectreal-platform/commit/678a20e82d4491be7122dbd60e467426f606a8e3))
* update dashboard components for improved styling and performance ([088247b](https://github.com/Vectreal/vectreal-platform/commit/088247ba235c8b2988aed7510e0846d5cfd78b87))
* Update package publishing process to use 'publish' target and add preflight checks ([ccfe373](https://github.com/Vectreal/vectreal-platform/commit/ccfe3736521555e3fd6f23334248dbc3251cbf98))
* update SceneShadows component to accept partial shadow configuration options ([0fd186a](https://github.com/Vectreal/vectreal-platform/commit/0fd186a71e6d87273a7fb7695e43a787edface0d))
* **viewer:** enhance canvas component with viewport detection and loading states ([542ce70](https://github.com/Vectreal/vectreal-platform/commit/542ce707225856c7704bfa1ce744b4322c4d42e8))
* **viewer:** implement InfoPopover component and integrate it into VectrealViewer; refactor overlay handling and loading states ([6d833dd](https://github.com/Vectreal/vectreal-platform/commit/6d833dd0809f1b018559b0d3d33244e98f46bf62))


### Bug Fixes

* adjust ESLint configuration to ignore Storybook files and update Storybook main configuration ([a53bc24](https://github.com/Vectreal/vectreal-platform/commit/a53bc2417c05626b25ffbfbc338bf824b5c62981))
* Adjust shadow settings and post-processing effects in the viewer; refine scene settings store for better state management ([8c1dc8d](https://github.com/Vectreal/vectreal-platform/commit/8c1dc8da997b774314e83468fe7cf6248baada84))
* **packages/viewer:** add 'storybook-addon-deep-controls' to ignoredDependencies in ESLint configuration ([bedcaf6](https://github.com/Vectreal/vectreal-platform/commit/bedcaf60a5f201d8f5ca63d35a40b8a5dac06fbf))
* **packages/viewer:** add manual dark mode support in VectrealViewer component using js ([aaf5a14](https://github.com/Vectreal/vectreal-platform/commit/aaf5a14cecfe3468f031a44aa5dab7d2025a6293))
* **packages/viewer:** adjust grid component to snap to bottom of model ([2e1a294](https://github.com/Vectreal/vectreal-platform/commit/2e1a294be481363310ac5abaa6e5c012041d780c))
* **packages/viewer:** adjust loading spinner styles ([286ccc7](https://github.com/Vectreal/vectreal-platform/commit/286ccc72ae7d6b043ca50f9182b7e6d821585161))
* **packages/viewer:** change tailwind styling to css modules styling ([273ec59](https://github.com/Vectreal/vectreal-platform/commit/273ec59d928e7f9018a36727860fa9d362e0cece))
* **packages/viewer:** dedup div with "vctrl-viewer" classname and add vctrl classnames to popover ([a00be5b](https://github.com/Vectreal/vectreal-platform/commit/a00be5b9186ad697d548d5b526af47bb04f29445))
* **packages/viewer:** default env preset + optional background color ([5ecc5d0](https://github.com/Vectreal/vectreal-platform/commit/5ecc5d0dd86afc24ecbc476d5a9599bee9223239))
* **packages/viewer:** disabled/stuttering SceneControls component ([361f6a1](https://github.com/Vectreal/vectreal-platform/commit/361f6a141499590dfe7b105b7a775bc64411dec8))
* **packages/viewer:** remove cross dependency to vctrl/hooks ([f150b31](https://github.com/Vectreal/vectreal-platform/commit/f150b310260f4461cc3bbffa50aaad1da255b679))
* **packages/viewer:** styling in info-popover component ([dfdd977](https://github.com/Vectreal/vectreal-platform/commit/dfdd97743943e5c1ffdcdc1166abe0978eb06b6c))
* **packages/viewer:** the clickable area of the info-popover footer ([de4c3d7](https://github.com/Vectreal/vectreal-platform/commit/de4c3d7bc17a6a36ac41b9121937478b218ceca2))
* **packages/viewer:** update className description and apply it to the outermost container ([3c5c3c1](https://github.com/Vectreal/vectreal-platform/commit/3c5c3c15238a16187ed8ae170d857786abb71ec8))
* **packages/viewer:** update CSS selectors for light and dark mode variables ([f1d43cd](https://github.com/Vectreal/vectreal-platform/commit/f1d43cd56dc267d35f508e585e5882d1bf0c5db9))
* **packages:** cross dependencies ([4fbe8b3](https://github.com/Vectreal/vectreal-platform/commit/4fbe8b3e07c09976758d7906a23a8780127b7479))
* **packages:** update dependencies in `package.json` with eslint nx plugin ([1eab9b7](https://github.com/Vectreal/vectreal-platform/commit/1eab9b718b821d3292d90e8b0e6ee1c3f72175b2))
* **project:** tailwind setup for packages + apps ([3240e01](https://github.com/Vectreal/vectreal-platform/commit/3240e01232d044b1dedcc50ae2634849e8f4aeb3))
* **project:** update postcss configuration in vite ([3dad878](https://github.com/Vectreal/vectreal-platform/commit/3dad878a62c9a63801c5ce26e184f4ed582ee6d9))
* **styles:** unify font family to 'DM Sans Variable' across components ([f241cf9](https://github.com/Vectreal/vectreal-platform/commit/f241cf9d7f532d0e272ca662a2d17d1ee3ec6414))
* **styles:** unify font family to 'DM Sans Variable' across components ([4f0ba88](https://github.com/Vectreal/vectreal-platform/commit/4f0ba880c63af986fb0ddb4cad598ea67feebad6))
* update homepage URLs and repository type in package.json files ([#343](https://github.com/Vectreal/vectreal-platform/issues/343)) ([b8d8c69](https://github.com/Vectreal/vectreal-platform/commit/b8d8c691cd632ee95e54708b76630d6194f4a06f))
* update loading spinner class and restore loadingThumbnail in LoadingWithThumbnail story ([010992a](https://github.com/Vectreal/vectreal-platform/commit/010992a5f920b824643a0910cbd7a2efb8963534))
* Update repository URLs in package.json files to point to vectreal-platform ([07e2864](https://github.com/Vectreal/vectreal-platform/commit/07e28644fd331a3c85ce2bbde2dd8bac446546bf))
* update styles and layout for improved responsiveness and consist… ([8247a25](https://github.com/Vectreal/vectreal-platform/commit/8247a25b252032da041f8f24ec549d72de8f2071))
* update styles and layout for improved responsiveness and consistency ([2f5ac4e](https://github.com/Vectreal/vectreal-platform/commit/2f5ac4e2a00e399e35a237377c946a54e2930378))


### Reverts

* remove release-please generated v0.14.0 changelog entry ([#366](https://github.com/Vectreal/vectreal-platform/issues/366)) ([4ef3b61](https://github.com/Vectreal/vectreal-platform/commit/4ef3b617e7b0a14fe5001b5371f67f2d65cdf819))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @vctrl/core bumped to 0.15.0

## [0.12.2](https://github.com/Vectreal/vectreal-platform/compare/workspace-v0.12.1...viewer-v0.12.2) (2026-04-07)


### Reverts

* remove release-please generated v0.14.0 changelog entry ([#366](https://github.com/Vectreal/vectreal-platform/issues/366)) ([4ef3b61](https://github.com/Vectreal/vectreal-platform/commit/4ef3b617e7b0a14fe5001b5371f67f2d65cdf819))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @vctrl/core bumped to 0.12.2

## [0.12.1](https://github.com/Vectreal/vectreal-platform/compare/viewer-v0.12.0...viewer-v0.12.1) (2026-04-07)


### Reverts

* remove release-please generated v0.14.0 changelog entry ([#366](https://github.com/Vectreal/vectreal-platform/issues/366)) ([4ef3b61](https://github.com/Vectreal/vectreal-platform/commit/4ef3b617e7b0a14fe5001b5371f67f2d65cdf819))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @vctrl/core bumped to 0.12.1

## [0.12.0](https://github.com/Vectreal/vectreal-platform/compare/viewer-v0.11.1...viewer-v0.12.0) (2026-04-04)


### Features

* add organization management features and written confirmation modal ([#341](https://github.com/Vectreal/vectreal-platform/issues/341)) ([15366a6](https://github.com/Vectreal/vectreal-platform/commit/15366a61cae778d5821ed6e39aec96ae36f4d004))


### Bug Fixes

* update homepage URLs and repository type in package.json files ([#343](https://github.com/Vectreal/vectreal-platform/issues/343)) ([b8d8c69](https://github.com/Vectreal/vectreal-platform/commit/b8d8c691cd632ee95e54708b76630d6194f4a06f))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @vctrl/core bumped to 0.12.0

## [0.11.1](https://github.com/Vectreal/vectreal-platform/compare/viewer-v0.11.0...viewer-v0.11.1) (2026-04-02)


### Bug Fixes

* Update repository URLs in package.json files to point to vectreal-platform ([07e2864](https://github.com/Vectreal/vectreal-platform/commit/07e28644fd331a3c85ce2bbde2dd8bac446546bf))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @vctrl/core bumped from 0.11.0 to 0.11.1

## [0.11.0](https://github.com/Vectreal/vectreal-platform/compare/viewer-v0.10.1...viewer-v0.11.0) (2026-04-02)


### Features

* Update package publishing process to use 'publish' target and add preflight checks ([ccfe373](https://github.com/Vectreal/vectreal-platform/commit/ccfe3736521555e3fd6f23334248dbc3251cbf98))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @vctrl/core bumped from 0.10.1 to 0.11.0

## [0.10.1](https://github.com/Vectreal/vectreal-platform/compare/viewer-v0.10.0...viewer-v0.10.1) (2026-04-02)


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @vctrl/core bumped from 0.10.0 to 0.10.1

## [0.10.0](https://github.com/Vectreal/vectreal-platform/compare/viewer-v0.9.5...viewer-v0.10.0) (2026-04-02)


### Features

* Add authentication callback route for handling OAuth code exchange ([64bd29c](https://github.com/Vectreal/vectreal-platform/commit/64bd29cc0ad178ddf4057e6b5da7fde5a2af504a))
* Add camera controls settings panel and enhance shadow settings configuration ([b552f6e](https://github.com/Vectreal/vectreal-platform/commit/b552f6ebc5f0cf552b5265d90cf3e850be56d8f2))
* Add Google logo SVG asset ([64bd29c](https://github.com/Vectreal/vectreal-platform/commit/64bd29cc0ad178ddf4057e6b5da7fde5a2af504a))
* Add GridBg component and integrate it into the HomePage; enhance scene bounds and camera options in VectrealViewer ([8c1dc8d](https://github.com/Vectreal/vectreal-platform/commit/8c1dc8da997b774314e83468fe7cf6248baada84))
* add platform app ([5a42716](https://github.com/Vectreal/vectreal-platform/commit/5a427161eb1757187ced8f4e590abe373fb131ea))
* add privacy policy and terms of service pages; implement global and MDX styles ([38022e6](https://github.com/Vectreal/vectreal-platform/commit/38022e6be2f392bf47f937dfbd0e3e169bf528ab))
* Add publisher buttons for 3D model processing ([64bd29c](https://github.com/Vectreal/vectreal-platform/commit/64bd29cc0ad178ddf4057e6b5da7fde5a2af504a))
* add scene thumbnail capture and loading thumbnail support in viewer ([5f97695](https://github.com/Vectreal/vectreal-platform/commit/5f9769547a96fc60c62dfbc497baa25747d1ff45))
* add scene thumbnail capture and loading thumbnail support in viewer ([c295065](https://github.com/Vectreal/vectreal-platform/commit/c2950657ea8fcf137afeb1913ca5510019ab19e8))
* Add social sign-in route for Google and GitHub authentication ([64bd29c](https://github.com/Vectreal/vectreal-platform/commit/64bd29cc0ad178ddf4057e6b5da7fde5a2af504a))
* add type-check step to CI workflow and enhance project configuration ([a41b2d0](https://github.com/Vectreal/vectreal-platform/commit/a41b2d05c41531df6f4791584aa729fe53d17082))
* add UI components ([5a42716](https://github.com/Vectreal/vectreal-platform/commit/5a427161eb1757187ced8f4e590abe373fb131ea))
* add various asset files including icons, manifest, and browser config for improved web app support ([a53bc24](https://github.com/Vectreal/vectreal-platform/commit/a53bc2417c05626b25ffbfbc338bf824b5c62981))
* Create a basic dashboard page component ([64bd29c](https://github.com/Vectreal/vectreal-platform/commit/64bd29cc0ad178ddf4057e6b5da7fde5a2af504a))
* Create logout route to handle user sign-out ([64bd29c](https://github.com/Vectreal/vectreal-platform/commit/64bd29cc0ad178ddf4057e6b5da7fde5a2af504a))
* Create sign-in layout with social login options ([64bd29c](https://github.com/Vectreal/vectreal-platform/commit/64bd29cc0ad178ddf4057e6b5da7fde5a2af504a))
* Create sign-up page with username, email, and password registration ([64bd29c](https://github.com/Vectreal/vectreal-platform/commit/64bd29cc0ad178ddf4057e6b5da7fde5a2af504a))
* Create Supabase client for server-side requests ([64bd29c](https://github.com/Vectreal/vectreal-platform/commit/64bd29cc0ad178ddf4057e6b5da7fde5a2af504a))
* enhance camera configuration and management across scene components ([fd218e6](https://github.com/Vectreal/vectreal-platform/commit/fd218e69bf476dd2011bba94f81f98a1b2ae51ff))
* enhance CI/CD workflows with quality gate and build steps ([b5ad615](https://github.com/Vectreal/vectreal-platform/commit/b5ad6156cb051d9b623f98a2b6ca589dbf5a89f2))
* enhance CI/CD workflows with quality gate and build steps ([1b7030b](https://github.com/Vectreal/vectreal-platform/commit/1b7030be629b5bffdf5a95ae05893950f76fac68))
* Enhance environment settings panel with environment configuration and sliders ([2393a51](https://github.com/Vectreal/vectreal-platform/commit/2393a518149b87f232cf7c5d083e6f86f8b089b5))
* enhance InfoPopover and Overlay components with new stories and improved styles ([e34163a](https://github.com/Vectreal/vectreal-platform/commit/e34163a33ebb0a3fe1dd0bfc818316f168b2c94d))
* enhance shared components and utils, add mobile navigation for docs ([b424033](https://github.com/Vectreal/vectreal-platform/commit/b4240331d005009a424be6058fe4db152775b950))
* enhance viewer loading and model handling with improved state m… ([7ce3e42](https://github.com/Vectreal/vectreal-platform/commit/7ce3e42c6282fa479a5bbb6d64d3c8a00d36507f))
* enhance viewer loading and model handling with improved state management and transitions ([00871ee](https://github.com/Vectreal/vectreal-platform/commit/00871ee4da9c5efbef6b8d18d139c1c0904696f5))
* enhance viewer loading and model handling with improved state management and transitions ([8ef422d](https://github.com/Vectreal/vectreal-platform/commit/8ef422df7fe2092873856428f34a2ee8db6983e0))
* first-run onboarding wizard + /docs site with Edit on GitHub ([15c48d9](https://github.com/Vectreal/vectreal-platform/commit/15c48d94eec13df39ee2077745e6e8f3d2aaa3e4))
* Implement advanced and basic optimization panels with toggle settings ([8e0bad2](https://github.com/Vectreal/vectreal-platform/commit/8e0bad2eeefd9a97dd61603518645c91bf2dc0bd))
* Implement authentication layout with user redirection ([64bd29c](https://github.com/Vectreal/vectreal-platform/commit/64bd29cc0ad178ddf4057e6b5da7fde5a2af504a))
* Implement email OTP confirmation route for user sign-up ([64bd29c](https://github.com/Vectreal/vectreal-platform/commit/64bd29cc0ad178ddf4057e6b5da7fde5a2af504a))
* Implement hook for capturing scene screenshots in 3D environment ([64bd29c](https://github.com/Vectreal/vectreal-platform/commit/64bd29cc0ad178ddf4057e6b5da7fde5a2af504a))
* Implement scene saving ([d292e95](https://github.com/Vectreal/vectreal-platform/commit/d292e9506efec4e3e2b3ba21c7fd0e46b1c9aeda))
* Implement sign-in page with email and password authentication ([64bd29c](https://github.com/Vectreal/vectreal-platform/commit/64bd29cc0ad178ddf4057e6b5da7fde5a2af504a))
* Implement theme session management with cookie storage ([64bd29c](https://github.com/Vectreal/vectreal-platform/commit/64bd29cc0ad178ddf4057e6b5da7fde5a2af504a))
* implement utility functions for API responses and styling ([5a42716](https://github.com/Vectreal/vectreal-platform/commit/5a427161eb1757187ced8f4e590abe373fb131ea))
* **packages/viewer:** add environment controls to `VectrealViewer` ([218abdd](https://github.com/Vectreal/vectreal-platform/commit/218abddac263cf2effeecf3c1196d5cad52acf5d))
* **packages/viewer:** add info popover to display additional info ([5547fb1](https://github.com/Vectreal/vectreal-platform/commit/5547fb1934f08f3ee2fc907e975c77006a176f36))
* **packages/viewer:** enhance Storybook configuration with deep controls and auto-generated documentation ([7df00eb](https://github.com/Vectreal/vectreal-platform/commit/7df00eb30a83c747109b79c5234f6a17791946d1))
* **packages/viewer:** update peer dependencies, add Storybook configuration, implement robust styling and remove postcss config files ([df8359a](https://github.com/Vectreal/vectreal-platform/commit/df8359a4824d265282634267683e8e4b007f423d))
* Refactor and enhance publisher settings components ([2a1eb68](https://github.com/Vectreal/vectreal-platform/commit/2a1eb687e157637d346a89f9ae97333e7265efcc))
* Refactor publisher layout and sidebar components ([2c43273](https://github.com/Vectreal/vectreal-platform/commit/2c43273b239a5d3f60de1d6b79cc417bea8154bf))
* Remove official-website in favor of vectreal-platform app ([e805770](https://github.com/Vectreal/vectreal-platform/commit/e805770e672100cb5c026e55f914587d543c3a27))
* Remove official-website in favor of vectreal-platform app ([#198](https://github.com/Vectreal/vectreal-platform/issues/198)) ([3c1019e](https://github.com/Vectreal/vectreal-platform/commit/3c1019ea1950ce1c99247c957e983078b563ce80))
* replace LoadingSpinner with CenteredSpinner in HeroScene and Model components ([678a20e](https://github.com/Vectreal/vectreal-platform/commit/678a20e82d4491be7122dbd60e467426f606a8e3))
* update dashboard components for improved styling and performance ([088247b](https://github.com/Vectreal/vectreal-platform/commit/088247ba235c8b2988aed7510e0846d5cfd78b87))
* update SceneShadows component to accept partial shadow configuration options ([0fd186a](https://github.com/Vectreal/vectreal-platform/commit/0fd186a71e6d87273a7fb7695e43a787edface0d))
* **viewer:** enhance canvas component with viewport detection and loading states ([542ce70](https://github.com/Vectreal/vectreal-platform/commit/542ce707225856c7704bfa1ce744b4322c4d42e8))
* **viewer:** implement InfoPopover component and integrate it into VectrealViewer; refactor overlay handling and loading states ([6d833dd](https://github.com/Vectreal/vectreal-platform/commit/6d833dd0809f1b018559b0d3d33244e98f46bf62))


### Bug Fixes

* adjust ESLint configuration to ignore Storybook files and update Storybook main configuration ([a53bc24](https://github.com/Vectreal/vectreal-platform/commit/a53bc2417c05626b25ffbfbc338bf824b5c62981))
* Adjust shadow settings and post-processing effects in the viewer; refine scene settings store for better state management ([8c1dc8d](https://github.com/Vectreal/vectreal-platform/commit/8c1dc8da997b774314e83468fe7cf6248baada84))
* **packages/viewer:** add 'storybook-addon-deep-controls' to ignoredDependencies in ESLint configuration ([bedcaf6](https://github.com/Vectreal/vectreal-platform/commit/bedcaf60a5f201d8f5ca63d35a40b8a5dac06fbf))
* **packages/viewer:** add manual dark mode support in VectrealViewer component using js ([aaf5a14](https://github.com/Vectreal/vectreal-platform/commit/aaf5a14cecfe3468f031a44aa5dab7d2025a6293))
* **packages/viewer:** adjust grid component to snap to bottom of model ([2e1a294](https://github.com/Vectreal/vectreal-platform/commit/2e1a294be481363310ac5abaa6e5c012041d780c))
* **packages/viewer:** adjust loading spinner styles ([286ccc7](https://github.com/Vectreal/vectreal-platform/commit/286ccc72ae7d6b043ca50f9182b7e6d821585161))
* **packages/viewer:** center default loading spinner ([6155c54](https://github.com/Vectreal/vectreal-platform/commit/6155c541f4323c9e5036b2537439e664f101bb40))
* **packages/viewer:** change tailwind styling to css modules styling ([273ec59](https://github.com/Vectreal/vectreal-platform/commit/273ec59d928e7f9018a36727860fa9d362e0cece))
* **packages/viewer:** dedup div with "vctrl-viewer" classname and add vctrl classnames to popover ([a00be5b](https://github.com/Vectreal/vectreal-platform/commit/a00be5b9186ad697d548d5b526af47bb04f29445))
* **packages/viewer:** default env preset + optional background color ([5ecc5d0](https://github.com/Vectreal/vectreal-platform/commit/5ecc5d0dd86afc24ecbc476d5a9599bee9223239))
* **packages/viewer:** disabled/stuttering SceneControls component ([361f6a1](https://github.com/Vectreal/vectreal-platform/commit/361f6a141499590dfe7b105b7a775bc64411dec8))
* **packages/viewer:** remove cross dependency to vctrl/hooks ([f150b31](https://github.com/Vectreal/vectreal-platform/commit/f150b310260f4461cc3bbffa50aaad1da255b679))
* **packages/viewer:** styling in info-popover component ([dfdd977](https://github.com/Vectreal/vectreal-platform/commit/dfdd97743943e5c1ffdcdc1166abe0978eb06b6c))
* **packages/viewer:** the clickable area of the info-popover footer ([de4c3d7](https://github.com/Vectreal/vectreal-platform/commit/de4c3d7bc17a6a36ac41b9121937478b218ceca2))
* **packages/viewer:** update className description and apply it to the outermost container ([3c5c3c1](https://github.com/Vectreal/vectreal-platform/commit/3c5c3c15238a16187ed8ae170d857786abb71ec8))
* **packages/viewer:** update CSS selectors for light and dark mode variables ([f1d43cd](https://github.com/Vectreal/vectreal-platform/commit/f1d43cd56dc267d35f508e585e5882d1bf0c5db9))
* **packages:** cross dependencies ([4fbe8b3](https://github.com/Vectreal/vectreal-platform/commit/4fbe8b3e07c09976758d7906a23a8780127b7479))
* **packages:** dependency management on build ([e25cade](https://github.com/Vectreal/vectreal-platform/commit/e25cade6e63e6a89b9913613eeeccc92c7b5ff6c))
* **packages:** update dependencies in `package.json` with eslint nx plugin ([1eab9b7](https://github.com/Vectreal/vectreal-platform/commit/1eab9b718b821d3292d90e8b0e6ee1c3f72175b2))
* **project:** tailwind setup for packages + apps ([3240e01](https://github.com/Vectreal/vectreal-platform/commit/3240e01232d044b1dedcc50ae2634849e8f4aeb3))
* **project:** update postcss configuration in vite ([3dad878](https://github.com/Vectreal/vectreal-platform/commit/3dad878a62c9a63801c5ce26e184f4ed582ee6d9))
* **styles:** unify font family to 'DM Sans Variable' across components ([f241cf9](https://github.com/Vectreal/vectreal-platform/commit/f241cf9d7f532d0e272ca662a2d17d1ee3ec6414))
* **styles:** unify font family to 'DM Sans Variable' across components ([4f0ba88](https://github.com/Vectreal/vectreal-platform/commit/4f0ba880c63af986fb0ddb4cad598ea67feebad6))
* update loading spinner class and restore loadingThumbnail in LoadingWithThumbnail story ([010992a](https://github.com/Vectreal/vectreal-platform/commit/010992a5f920b824643a0910cbd7a2efb8963534))
* update styles and layout for improved responsiveness and consist… ([8247a25](https://github.com/Vectreal/vectreal-platform/commit/8247a25b252032da041f8f24ec549d72de8f2071))
* update styles and layout for improved responsiveness and consistency ([2f5ac4e](https://github.com/Vectreal/vectreal-platform/commit/2f5ac4e2a00e399e35a237377c946a54e2930378))

## [0.10.0](https://github.com/Vectreal/vectreal-platform/compare/viewer-v0.9.5...viewer-v0.10.0) (2026-04-02)


### Features

* Add authentication callback route for handling OAuth code exchange ([64bd29c](https://github.com/Vectreal/vectreal-platform/commit/64bd29cc0ad178ddf4057e6b5da7fde5a2af504a))
* Add camera controls settings panel and enhance shadow settings configuration ([b552f6e](https://github.com/Vectreal/vectreal-platform/commit/b552f6ebc5f0cf552b5265d90cf3e850be56d8f2))
* Add Google logo SVG asset ([64bd29c](https://github.com/Vectreal/vectreal-platform/commit/64bd29cc0ad178ddf4057e6b5da7fde5a2af504a))
* Add GridBg component and integrate it into the HomePage; enhance scene bounds and camera options in VectrealViewer ([8c1dc8d](https://github.com/Vectreal/vectreal-platform/commit/8c1dc8da997b774314e83468fe7cf6248baada84))
* add platform app ([5a42716](https://github.com/Vectreal/vectreal-platform/commit/5a427161eb1757187ced8f4e590abe373fb131ea))
* add privacy policy and terms of service pages; implement global and MDX styles ([38022e6](https://github.com/Vectreal/vectreal-platform/commit/38022e6be2f392bf47f937dfbd0e3e169bf528ab))
* Add publisher buttons for 3D model processing ([64bd29c](https://github.com/Vectreal/vectreal-platform/commit/64bd29cc0ad178ddf4057e6b5da7fde5a2af504a))
* add scene thumbnail capture and loading thumbnail support in viewer ([5f97695](https://github.com/Vectreal/vectreal-platform/commit/5f9769547a96fc60c62dfbc497baa25747d1ff45))
* add scene thumbnail capture and loading thumbnail support in viewer ([c295065](https://github.com/Vectreal/vectreal-platform/commit/c2950657ea8fcf137afeb1913ca5510019ab19e8))
* Add social sign-in route for Google and GitHub authentication ([64bd29c](https://github.com/Vectreal/vectreal-platform/commit/64bd29cc0ad178ddf4057e6b5da7fde5a2af504a))
* add type-check step to CI workflow and enhance project configuration ([a41b2d0](https://github.com/Vectreal/vectreal-platform/commit/a41b2d05c41531df6f4791584aa729fe53d17082))
* add UI components ([5a42716](https://github.com/Vectreal/vectreal-platform/commit/5a427161eb1757187ced8f4e590abe373fb131ea))
* add various asset files including icons, manifest, and browser config for improved web app support ([a53bc24](https://github.com/Vectreal/vectreal-platform/commit/a53bc2417c05626b25ffbfbc338bf824b5c62981))
* Create a basic dashboard page component ([64bd29c](https://github.com/Vectreal/vectreal-platform/commit/64bd29cc0ad178ddf4057e6b5da7fde5a2af504a))
* Create logout route to handle user sign-out ([64bd29c](https://github.com/Vectreal/vectreal-platform/commit/64bd29cc0ad178ddf4057e6b5da7fde5a2af504a))
* Create sign-in layout with social login options ([64bd29c](https://github.com/Vectreal/vectreal-platform/commit/64bd29cc0ad178ddf4057e6b5da7fde5a2af504a))
* Create sign-up page with username, email, and password registration ([64bd29c](https://github.com/Vectreal/vectreal-platform/commit/64bd29cc0ad178ddf4057e6b5da7fde5a2af504a))
* Create Supabase client for server-side requests ([64bd29c](https://github.com/Vectreal/vectreal-platform/commit/64bd29cc0ad178ddf4057e6b5da7fde5a2af504a))
* enhance camera configuration and management across scene components ([fd218e6](https://github.com/Vectreal/vectreal-platform/commit/fd218e69bf476dd2011bba94f81f98a1b2ae51ff))
* enhance CI/CD workflows with quality gate and build steps ([b5ad615](https://github.com/Vectreal/vectreal-platform/commit/b5ad6156cb051d9b623f98a2b6ca589dbf5a89f2))
* enhance CI/CD workflows with quality gate and build steps ([1b7030b](https://github.com/Vectreal/vectreal-platform/commit/1b7030be629b5bffdf5a95ae05893950f76fac68))
* Enhance environment settings panel with environment configuration and sliders ([2393a51](https://github.com/Vectreal/vectreal-platform/commit/2393a518149b87f232cf7c5d083e6f86f8b089b5))
* enhance InfoPopover and Overlay components with new stories and improved styles ([e34163a](https://github.com/Vectreal/vectreal-platform/commit/e34163a33ebb0a3fe1dd0bfc818316f168b2c94d))
* enhance shared components and utils, add mobile navigation for docs ([b424033](https://github.com/Vectreal/vectreal-platform/commit/b4240331d005009a424be6058fe4db152775b950))
* enhance viewer loading and model handling with improved state m… ([7ce3e42](https://github.com/Vectreal/vectreal-platform/commit/7ce3e42c6282fa479a5bbb6d64d3c8a00d36507f))
* enhance viewer loading and model handling with improved state management and transitions ([00871ee](https://github.com/Vectreal/vectreal-platform/commit/00871ee4da9c5efbef6b8d18d139c1c0904696f5))
* enhance viewer loading and model handling with improved state management and transitions ([8ef422d](https://github.com/Vectreal/vectreal-platform/commit/8ef422df7fe2092873856428f34a2ee8db6983e0))
* first-run onboarding wizard + /docs site with Edit on GitHub ([15c48d9](https://github.com/Vectreal/vectreal-platform/commit/15c48d94eec13df39ee2077745e6e8f3d2aaa3e4))
* Implement advanced and basic optimization panels with toggle settings ([8e0bad2](https://github.com/Vectreal/vectreal-platform/commit/8e0bad2eeefd9a97dd61603518645c91bf2dc0bd))
* Implement authentication layout with user redirection ([64bd29c](https://github.com/Vectreal/vectreal-platform/commit/64bd29cc0ad178ddf4057e6b5da7fde5a2af504a))
* Implement email OTP confirmation route for user sign-up ([64bd29c](https://github.com/Vectreal/vectreal-platform/commit/64bd29cc0ad178ddf4057e6b5da7fde5a2af504a))
* Implement hook for capturing scene screenshots in 3D environment ([64bd29c](https://github.com/Vectreal/vectreal-platform/commit/64bd29cc0ad178ddf4057e6b5da7fde5a2af504a))
* Implement scene saving ([d292e95](https://github.com/Vectreal/vectreal-platform/commit/d292e9506efec4e3e2b3ba21c7fd0e46b1c9aeda))
* Implement sign-in page with email and password authentication ([64bd29c](https://github.com/Vectreal/vectreal-platform/commit/64bd29cc0ad178ddf4057e6b5da7fde5a2af504a))
* Implement theme session management with cookie storage ([64bd29c](https://github.com/Vectreal/vectreal-platform/commit/64bd29cc0ad178ddf4057e6b5da7fde5a2af504a))
* implement utility functions for API responses and styling ([5a42716](https://github.com/Vectreal/vectreal-platform/commit/5a427161eb1757187ced8f4e590abe373fb131ea))
* **packages/viewer:** add environment controls to `VectrealViewer` ([218abdd](https://github.com/Vectreal/vectreal-platform/commit/218abddac263cf2effeecf3c1196d5cad52acf5d))
* **packages/viewer:** add info popover to display additional info ([5547fb1](https://github.com/Vectreal/vectreal-platform/commit/5547fb1934f08f3ee2fc907e975c77006a176f36))
* **packages/viewer:** enhance Storybook configuration with deep controls and auto-generated documentation ([7df00eb](https://github.com/Vectreal/vectreal-platform/commit/7df00eb30a83c747109b79c5234f6a17791946d1))
* **packages/viewer:** update peer dependencies, add Storybook configuration, implement robust styling and remove postcss config files ([df8359a](https://github.com/Vectreal/vectreal-platform/commit/df8359a4824d265282634267683e8e4b007f423d))
* Refactor and enhance publisher settings components ([2a1eb68](https://github.com/Vectreal/vectreal-platform/commit/2a1eb687e157637d346a89f9ae97333e7265efcc))
* Refactor publisher layout and sidebar components ([2c43273](https://github.com/Vectreal/vectreal-platform/commit/2c43273b239a5d3f60de1d6b79cc417bea8154bf))
* Remove official-website in favor of vectreal-platform app ([e805770](https://github.com/Vectreal/vectreal-platform/commit/e805770e672100cb5c026e55f914587d543c3a27))
* Remove official-website in favor of vectreal-platform app ([#198](https://github.com/Vectreal/vectreal-platform/issues/198)) ([3c1019e](https://github.com/Vectreal/vectreal-platform/commit/3c1019ea1950ce1c99247c957e983078b563ce80))
* replace LoadingSpinner with CenteredSpinner in HeroScene and Model components ([678a20e](https://github.com/Vectreal/vectreal-platform/commit/678a20e82d4491be7122dbd60e467426f606a8e3))
* update dashboard components for improved styling and performance ([088247b](https://github.com/Vectreal/vectreal-platform/commit/088247ba235c8b2988aed7510e0846d5cfd78b87))
* update SceneShadows component to accept partial shadow configuration options ([0fd186a](https://github.com/Vectreal/vectreal-platform/commit/0fd186a71e6d87273a7fb7695e43a787edface0d))
* **viewer:** enhance canvas component with viewport detection and loading states ([542ce70](https://github.com/Vectreal/vectreal-platform/commit/542ce707225856c7704bfa1ce744b4322c4d42e8))
* **viewer:** implement InfoPopover component and integrate it into VectrealViewer; refactor overlay handling and loading states ([6d833dd](https://github.com/Vectreal/vectreal-platform/commit/6d833dd0809f1b018559b0d3d33244e98f46bf62))


### Bug Fixes

* adjust ESLint configuration to ignore Storybook files and update Storybook main configuration ([a53bc24](https://github.com/Vectreal/vectreal-platform/commit/a53bc2417c05626b25ffbfbc338bf824b5c62981))
* Adjust shadow settings and post-processing effects in the viewer; refine scene settings store for better state management ([8c1dc8d](https://github.com/Vectreal/vectreal-platform/commit/8c1dc8da997b774314e83468fe7cf6248baada84))
* **packages/viewer:** add 'storybook-addon-deep-controls' to ignoredDependencies in ESLint configuration ([bedcaf6](https://github.com/Vectreal/vectreal-platform/commit/bedcaf60a5f201d8f5ca63d35a40b8a5dac06fbf))
* **packages/viewer:** add manual dark mode support in VectrealViewer component using js ([aaf5a14](https://github.com/Vectreal/vectreal-platform/commit/aaf5a14cecfe3468f031a44aa5dab7d2025a6293))
* **packages/viewer:** adjust grid component to snap to bottom of model ([2e1a294](https://github.com/Vectreal/vectreal-platform/commit/2e1a294be481363310ac5abaa6e5c012041d780c))
* **packages/viewer:** adjust loading spinner styles ([286ccc7](https://github.com/Vectreal/vectreal-platform/commit/286ccc72ae7d6b043ca50f9182b7e6d821585161))
* **packages/viewer:** center default loading spinner ([6155c54](https://github.com/Vectreal/vectreal-platform/commit/6155c541f4323c9e5036b2537439e664f101bb40))
* **packages/viewer:** change tailwind styling to css modules styling ([273ec59](https://github.com/Vectreal/vectreal-platform/commit/273ec59d928e7f9018a36727860fa9d362e0cece))
* **packages/viewer:** dedup div with "vctrl-viewer" classname and add vctrl classnames to popover ([a00be5b](https://github.com/Vectreal/vectreal-platform/commit/a00be5b9186ad697d548d5b526af47bb04f29445))
* **packages/viewer:** default env preset + optional background color ([5ecc5d0](https://github.com/Vectreal/vectreal-platform/commit/5ecc5d0dd86afc24ecbc476d5a9599bee9223239))
* **packages/viewer:** disabled/stuttering SceneControls component ([361f6a1](https://github.com/Vectreal/vectreal-platform/commit/361f6a141499590dfe7b105b7a775bc64411dec8))
* **packages/viewer:** remove cross dependency to vctrl/hooks ([f150b31](https://github.com/Vectreal/vectreal-platform/commit/f150b310260f4461cc3bbffa50aaad1da255b679))
* **packages/viewer:** styling in info-popover component ([dfdd977](https://github.com/Vectreal/vectreal-platform/commit/dfdd97743943e5c1ffdcdc1166abe0978eb06b6c))
* **packages/viewer:** the clickable area of the info-popover footer ([de4c3d7](https://github.com/Vectreal/vectreal-platform/commit/de4c3d7bc17a6a36ac41b9121937478b218ceca2))
* **packages/viewer:** update className description and apply it to the outermost container ([3c5c3c1](https://github.com/Vectreal/vectreal-platform/commit/3c5c3c15238a16187ed8ae170d857786abb71ec8))
* **packages/viewer:** update CSS selectors for light and dark mode variables ([f1d43cd](https://github.com/Vectreal/vectreal-platform/commit/f1d43cd56dc267d35f508e585e5882d1bf0c5db9))
* **packages:** cross dependencies ([4fbe8b3](https://github.com/Vectreal/vectreal-platform/commit/4fbe8b3e07c09976758d7906a23a8780127b7479))
* **packages:** dependency management on build ([e25cade](https://github.com/Vectreal/vectreal-platform/commit/e25cade6e63e6a89b9913613eeeccc92c7b5ff6c))
* **packages:** update dependencies in `package.json` with eslint nx plugin ([1eab9b7](https://github.com/Vectreal/vectreal-platform/commit/1eab9b718b821d3292d90e8b0e6ee1c3f72175b2))
* **project:** tailwind setup for packages + apps ([3240e01](https://github.com/Vectreal/vectreal-platform/commit/3240e01232d044b1dedcc50ae2634849e8f4aeb3))
* **project:** update postcss configuration in vite ([3dad878](https://github.com/Vectreal/vectreal-platform/commit/3dad878a62c9a63801c5ce26e184f4ed582ee6d9))
* **styles:** unify font family to 'DM Sans Variable' across components ([f241cf9](https://github.com/Vectreal/vectreal-platform/commit/f241cf9d7f532d0e272ca662a2d17d1ee3ec6414))
* **styles:** unify font family to 'DM Sans Variable' across components ([4f0ba88](https://github.com/Vectreal/vectreal-platform/commit/4f0ba880c63af986fb0ddb4cad598ea67feebad6))
* update loading spinner class and restore loadingThumbnail in LoadingWithThumbnail story ([010992a](https://github.com/Vectreal/vectreal-platform/commit/010992a5f920b824643a0910cbd7a2efb8963534))
* update styles and layout for improved responsiveness and consist… ([8247a25](https://github.com/Vectreal/vectreal-platform/commit/8247a25b252032da041f8f24ec549d72de8f2071))
* update styles and layout for improved responsiveness and consistency ([2f5ac4e](https://github.com/Vectreal/vectreal-platform/commit/2f5ac4e2a00e399e35a237377c946a54e2930378))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @vctrl/core bumped from 0.9.5 to 0.10.0
