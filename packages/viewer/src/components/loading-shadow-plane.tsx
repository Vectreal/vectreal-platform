/*
  Its own compositing layer (`will-change`), like the thumbnail's blurred
  layers: the loader above it repaints as its words change, and a blur
  sharing that layer could be re-run on the repainted rect alone.
*/
const LoadingShadowPlane = () => {
	return (
		<div className="vv:bg-background/45 vv:pointer-events-none vv:absolute vv:top-1/2 vv:left-1/2 vv:z-0 vv:h-24 vv:w-44 vv:-translate-x-1/2 vv:-translate-y-1/2 vv:rounded-full vv:blur-2xl vv:will-change-transform" />
	)
}

export default LoadingShadowPlane
