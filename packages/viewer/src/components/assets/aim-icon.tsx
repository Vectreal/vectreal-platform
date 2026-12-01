interface IconProps {
	className?: string
}

/** The crosshair of a handle for the point something looks or aims at. */
const AimIcon = ({ className }: IconProps) => (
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
		<circle cx="12" cy="12" r="6" />
		<path d="M12 2v4M12 18v4M2 12h4M18 12h4" />
	</svg>
)

export default AimIcon
