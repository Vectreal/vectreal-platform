/**
 * The house idiom for a link sitting on a section's heading row, as scene
 * detail draws Access and Embed code.
 *
 * A ghost button rather than `variant="link"`, which has no other call site in
 * the repo: the underlines were invented here, and then two of the variant's
 * own defaults were overridden to make them tolerable. `text-xs` and the muted
 * foreground keep it from competing with the `text-h4` title beside it.
 */
export const HEADING_LINK_CLASS =
	'text-muted-foreground hover:text-foreground text-xs'

/**
 * The same link closing a collapsible section's open content, as the
 * Publisher draws Access and Embed code: its row is the toggle, so the link
 * moved off it. No button padding or hover fill, so its text lines up with
 * the content above and its focus ring stays inside the item's clip.
 */
export const CONTENT_LINK_CLASS =
	'text-muted-foreground hover:text-foreground h-auto px-0 py-0.5 text-xs hover:bg-transparent'
