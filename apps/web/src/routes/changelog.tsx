import { createFileRoute } from "@tanstack/react-router"
import markdown from "../../../../packages/core/CHANGELOG.md?raw"
import { Badge } from "@/components/ui/badge"
import {
  type ChangelogBlock,
  formatDay,
  parseChangelog,
  parseInline,
} from "@/lib/changelog"
import { textLink } from "@/lib/link"
import { cn } from "@/lib/utils"

const TITLE = "Changelog | RTK Query Devtools"
const DESCRIPTION =
  "Every release of rtk-query-devtools: what changed, why, and what to do when upgrading."
const URL = "https://rtk-query-devtools.ryck.dev/changelog"
const REPO = "https://github.com/ryck/rtk-query-devtools"

export const Route = createFileRoute("/changelog")({
  component: Changelog,
  // Overrides the root defaults, as /features does.
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:url", content: URL },
      { name: "twitter:title", content: TITLE },
      { name: "twitter:description", content: DESCRIPTION },
    ],
    links: [{ rel: "canonical", href: URL }],
  }),
})

// Parsed at build time: the page is prerendered, and a line the parser
// doesn't know fails the build rather than rendering wrongly.
const releases = parseChangelog(markdown)

declare global {
  interface ImportMetaEnv {
    /** Version → npm publish time, inlined by vite.config.ts. */
    readonly RELEASE_DATES: Record<string, string | undefined>
  }
}

const releaseDates = import.meta.env.RELEASE_DATES

/** "0.5.0" → "v0-5-0", since a dotted id needs escaping in CSS selectors. */
const anchor = (version: string) => `v${version.replaceAll(".", "-")}`

function Changelog() {
  return (
    <main className="mx-auto max-w-5xl px-6 py-16 sm:py-20">
      <span className="font-mono text-xs tracking-[0.2em] text-primary uppercase">
        Changelog
      </span>
      <h1 className="mt-4 max-w-2xl text-3xl leading-tight font-semibold text-balance text-foreground sm:text-4xl">
        What changed, and when.
      </h1>
      <p className="mt-4 max-w-2xl text-base leading-relaxed text-muted-foreground">
        Every release of the package, newest first, generated from the
        changesets that shipped it. Breaking changes say what to do when you
        upgrade.{" "}
        <a
          href={`${REPO}/blob/main/packages/core/CHANGELOG.md`}
          target="_blank"
          rel="noreferrer"
          className={textLink}
        >
          View on GitHub
        </a>
      </p>

      <nav aria-label="Releases" className="mt-8 flex flex-wrap gap-2">
        {releases.map((release) => (
          // A pill index, not prose links, so not `textLink` (see
          // lib/link.ts), matching the section index on /features.
          <Badge
            key={release.version}
            variant="outline"
            className="h-auto px-3 py-1 font-mono text-muted-foreground transition-colors hover:border-mist hover:text-foreground"
            // False positive: Base UI's `render` prop is a template; the
            // anchor takes the version below as its children.
            // oxlint-disable-next-line jsx-a11y/anchor-has-content, jsx-a11y/control-has-associated-label
            render={<a href={`#${anchor(release.version)}`} />}
          >
            {release.version}
          </Badge>
        ))}
      </nav>

      <div className="mt-8">
        {releases.map((release) => (
          <section
            key={release.version}
            id={anchor(release.version)}
            className="scroll-mt-24 border-t border-border pt-10 pb-6 first:border-t-0"
          >
            <h2 className="flex items-baseline gap-3 font-mono text-2xl font-semibold text-foreground">
              {release.version}
              <ReleaseDate iso={releaseDates[release.version]} />
              <a
                href={`https://www.npmjs.com/package/rtk-query-devtools/v/${release.version}`}
                target="_blank"
                rel="noreferrer"
                className={cn(
                  textLink,
                  "text-xs font-normal text-muted-foreground"
                )}
              >
                npm
              </a>
            </h2>
            {release.groups.map((group) => (
              <div key={group.title} className="mt-6">
                <h3 className="mb-3 font-mono text-xs tracking-[0.2em] text-primary uppercase">
                  {group.title}
                </h3>
                <ul className="max-w-3xl list-disc space-y-5 pl-5 text-sm leading-relaxed text-pretty text-muted-foreground marker:text-border">
                  {group.entries.map((entry, i) => (
                    <li key={entry.commit ?? i} className="space-y-3">
                      {entry.blocks.map((block, j) => (
                        <Block
                          key={blockKey(block)}
                          block={block}
                          commit={j === 0 ? entry.commit : undefined}
                        />
                      ))}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </section>
        ))}
      </div>
    </main>
  )
}

/** Absent for a version npm hasn't published yet; the next deploy adds it. */
function ReleaseDate({ iso }: { iso: string | undefined }) {
  if (!iso) return null
  return (
    <time
      dateTime={iso}
      className="font-sans text-sm font-normal text-muted-foreground"
    >
      {formatDay(iso)}
    </time>
  )
}

function blockKey(block: ChangelogBlock): string {
  if (block.kind === "paragraph") return block.text
  if (block.kind === "list") return block.items.join("\n")
  return block.code
}

function Block({
  block,
  commit,
}: {
  block: ChangelogBlock
  /** Linked at the end of an entry's first paragraph. */
  commit?: string
}) {
  if (block.kind === "list") {
    return (
      <ul className="list-[circle] space-y-2 pl-5">
        {block.items.map((item) => (
          <li key={item}>
            <Inline text={item} />
          </li>
        ))}
      </ul>
    )
  }
  if (block.kind === "code") {
    return (
      <pre className="overflow-x-auto rounded-lg border border-border bg-muted p-3 font-mono text-xs leading-relaxed">
        <code>
          {block.code.split("\n").map((line, i) => (
            <span
              // Lines can repeat (blank ones do), and a prerendered block never
              // reorders, so position is the identity.
              // oxlint-disable-next-line react/no-array-index-key
              key={i}
              className={cn(
                "block",
                block.language === "diff" &&
                  line.startsWith("+") &&
                  "text-success",
                block.language === "diff" &&
                  line.startsWith("-") &&
                  "text-destructive"
              )}
            >
              {line || " "}
            </span>
          ))}
        </code>
      </pre>
    )
  }
  return (
    <p>
      <Inline text={block.text} />
      {commit && (
        <>
          {" "}
          <a
            href={`${REPO}/commit/${commit}`}
            target="_blank"
            rel="noreferrer"
            aria-label={`Commit ${commit}`}
            className={cn(textLink, "font-mono text-xs")}
          >
            {commit}
          </a>
        </>
      )}
    </p>
  )
}

function Inline({ text }: { text: string }) {
  return (
    <>
      {parseInline(text).map((part, i) => {
        const content = part.code ? (
          <code className="font-mono text-[0.92em] text-foreground [font-variant-ligatures:none]">
            {part.text}
          </code>
        ) : part.bold ? (
          <strong className="font-semibold text-foreground">{part.text}</strong>
        ) : (
          part.text
        )
        // Parts can repeat (" and "), and a prerendered string never
        // reorders, so position is the identity in both branches below.
        return part.href ? (
          <a
            // oxlint-disable-next-line react/no-array-index-key
            key={i}
            href={part.href}
            target="_blank"
            rel="noreferrer"
            className={textLink}
          >
            {content}
          </a>
        ) : (
          // oxlint-disable-next-line react/no-array-index-key
          <span key={i}>{content}</span>
        )
      })}
    </>
  )
}
