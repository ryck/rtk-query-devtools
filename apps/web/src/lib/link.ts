/**
 * The single treatment for text links: footer and inline prose.
 *
 * A hairline underline rather than colour alone, so links are identifiable
 * without relying on a colour difference that's easy to miss against this
 * palette's muted body text. Both the text and the underline brighten on
 * hover, which also covers links that already sit at full contrast.
 *
 * Deliberately *not* applied to the things that only look like links: the
 * brand wordmark, the calls to action carrying `buttonVariants` (the homepage
 * Playground button and both on the 404 page), and the pill-shaped section
 * index on /features. Those are different affordances and underlining them
 * would flatten the distinction.
 */
export const textLink =
  "underline decoration-border underline-offset-2 transition-colors hover:text-foreground hover:decoration-muted-foreground"

/**
 * The header nav's links, as on ryck.dev: muted until hovered, with no
 * underline, and a line of the accent under the current page.
 */
export const navLink = "relative transition-colors hover:text-foreground"

/** Applied alongside `navLink` for the current route. */
export const navLinkActive =
  "text-foreground after:absolute after:inset-x-0 after:-bottom-1.5 after:h-0.5 after:rounded-[1px] after:bg-primary"
