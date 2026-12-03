import type { Ref } from 'react'

interface IconProps {
	className?: string
	ref?: Ref<SVGSVGElement>
}

/**
 * The joined arrows of a handle that brings something closer or farther,
 * lying left and right: the Distance grip turns them along its line.
 */
const DistanceIcon = ({ className, ref }: IconProps) => (
	<svg
		ref={ref}
		className={className}
		viewBox="0 0 24 24"
		fill="none"
		stroke="currentColor"
		strokeWidth="2"
		strokeLinecap="round"
		strokeLinejoin="round"
		xmlns="http://www.w3.org/2000/svg"
	>
		<path d="M4 12h16M8 8l-4 4 4 4M16 8l4 4-4 4" />
	</svg>
)

export default DistanceIcon
