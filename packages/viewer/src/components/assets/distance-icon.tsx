interface IconProps {
	className?: string
}

/** The up and down arrows of a handle that brings something closer or farther. */
const DistanceIcon = ({ className }: IconProps) => (
	<svg
		className={className}
		viewBox="0 0 24 24"
		fill="none"
		stroke="currentColor"
		strokeWidth="2"
		strokeLinecap="round"
		strokeLinejoin="round"
		xmlns="http://www.w3.org/2000/svg"
	>
		<path d="M12 4v16M8 8l4-4 4 4M8 16l4 4 4-4" />
	</svg>
)

export default DistanceIcon
