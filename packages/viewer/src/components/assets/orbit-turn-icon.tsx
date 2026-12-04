interface IconProps {
	className?: string
}

/** The curved left and right arrows of a Turn handle: around the model, at one height. */
const OrbitTurnIcon = ({ className }: IconProps) => (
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
		<path d="M4 14Q12 6 20 14M4 14h4.5M4 14V9.5M20 14h-4.5M20 14V9.5" />
	</svg>
)

export default OrbitTurnIcon
