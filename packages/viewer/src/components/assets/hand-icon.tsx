interface IconProps {
	className?: string
}

/** A pointing hand, filled white with a dark edge so it reads on any scene. */
const HandIcon = ({ className }: IconProps) => (
	<svg
		className={className}
		viewBox="0 0 24 24"
		fill="#fff"
		stroke="#111"
		strokeWidth="1.1"
		strokeLinejoin="round"
		xmlns="http://www.w3.org/2000/svg"
	>
		<path d="M9 11V4.5a1.5 1.5 0 0 1 3 0V10l.1-1.4a1.5 1.5 0 0 1 3 .1V11l.1-.9a1.5 1.5 0 0 1 3 .2v4.2c0 3.6-2.6 6.5-6.2 6.5h-.6c-2 0-3.5-.9-4.6-2.5L3.6 14.3a1.5 1.5 0 0 1 2.3-1.9L9 15z" />
	</svg>
)

export default HandIcon
