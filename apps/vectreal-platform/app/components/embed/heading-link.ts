/**
 * The house idiom for a link sitting on a section's heading row.
 *
 * A ghost button rather than `variant="link"`, which has no other call site in
 * the repo: the underlines were invented here, and then two of the variant's
 * own defaults were overridden to make them tolerable. `text-xs` and the muted
 * foreground keep it from competing with the `text-h4` title beside it.
 */
export const HEADING_LINK_CLASS =
	'text-muted-foreground hover:text-foreground text-xs'
