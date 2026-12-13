interface IconProps {
	className?: string
}

/** A turn arrow: a grip that turns everything around the model. */
const TurnIcon = ({ className }: IconProps) => (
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
		<path d="M21 12a9 9 0 1 1-3-6.7" />
		<path d="M21 3v6h-6" />
	</svg>
)

export default TurnIcon
