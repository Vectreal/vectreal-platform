import failOnConsole from 'vitest-fail-on-console'

/*
  A test that warns or errors fails. Unexpected console output buried one
  failing test at line 5,941 of a 6,994-line CI log, under 288 React act()
  warnings. A test that logs on purpose spies on the method and asserts the
  call, which also replaces the method this guard watches. `info` and `log`
  stay allowed: `silent: 'passed-only'` keeps them for a failing test only.
*/
failOnConsole({ shouldFailOnWarn: true, shouldFailOnError: true })

/*
  jsdom has no 2D context because its optional `canvas` peer is never built (see
  `ignoredBuiltDependencies` in pnpm-workspace.yaml). Its `getContext` already
  returns null, and code here already checks for that; it also prints "Not
  implemented" through jsdom's virtual console on every call. Answering null
  directly keeps every spec on the same path without the message.
*/
if (typeof HTMLCanvasElement !== 'undefined') {
	HTMLCanvasElement.prototype.getContext = (() =>
		null) as typeof HTMLCanvasElement.prototype.getContext
}

/*
  Same for `window.scrollTo`: a no-op in jsdom that prints "Not implemented"
  on every call.
*/
if (typeof window !== 'undefined') {
	window.scrollTo = (() => undefined) as typeof window.scrollTo
}

/*
  A press made with `fireEvent` never makes its pointer active, and since jsdom
  31.1 `setPointerCapture` throws `NotFoundError` for an inactive pointer, as a
  browser does. Radix's slider and select capture on every press, so capture
  does nothing here, as when jsdom had no such methods.
*/
if (typeof Element !== 'undefined') {
	Element.prototype.setPointerCapture = () => undefined
	Element.prototype.releasePointerCapture = () => undefined
	Element.prototype.hasPointerCapture = () => false
}

/*
  jsdom runs no CSS animation, so it never fires `animationend`. Since jsdom
  31 its computed style reads `animation-name` from the page's stylesheets,
  and vaul injects one that gives a closing drawer `slideToBottom`: Radix's
  Presence then waits for an `animationend` that never comes, and the drawer
  stays mounted forever. Turning animations off restores what jsdom 30
  reported, `none`, so Presence unmounts at once as it does with reduced
  motion.
*/
if (typeof document !== 'undefined') {
	const noAnimations = document.createElement('style')
	noAnimations.textContent =
		'*, *::before, *::after { animation: none !important; }'
	document.head.append(noAnimations)
}
