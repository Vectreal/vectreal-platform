interface IconProps {
	className?: string
}

/** The curved up and down arrows of a Height handle: over the model, at one turn. */
const OrbitHeightIcon = ({ className }: IconProps) => (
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
		<path d="M14 4Q6 12 14 20M14 4v4.5M14 4H9.5M14 20v-4.5M14 20H9.5" />
	</svg>
)

export default OrbitHeightIcon
