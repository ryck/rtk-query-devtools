const SITE_URL = "https://rtk-query-devtools.ryck.dev/"

/**
 * The meta tags for one of the OG cards that scripts/og-image.mjs renders
 * into public/: `og-image` for the home page, `og-features` and so on for
 * the others. A page's tags replace the root's, as TanStack keeps the deepest
 * route's value for each name or property.
 */
export function ogCard(file: string, alt: string) {
  return [
    // Absolute URLs, because unfurlers don't resolve relative paths.
    // Animated: the command typed out, then the board's rows, or on
    // /features the feature clips.
    { property: "og:image", content: `${SITE_URL}${file}.gif` },
    { property: "og:image:type", content: "image/gif" },
    { property: "og:image:width", content: "1200" },
    { property: "og:image:height", content: "630" },
    { property: "og:image:alt", content: alt },
    // The same, as a video: Telegram shows only a GIF's first frame
    { property: "og:video", content: `${SITE_URL}${file}.mp4` },
    { property: "og:video:type", content: "video/mp4" },
    { property: "og:video:width", content: "1200" },
    { property: "og:video:height", content: "630" },
    { name: "twitter:image", content: `${SITE_URL}${file}.gif` },
    { name: "twitter:image:alt", content: alt },
  ]
}
