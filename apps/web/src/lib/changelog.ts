export type ChangelogBlock =
  | { kind: "paragraph"; text: string }
  | { kind: "list"; items: string[] }
  | { kind: "code"; language: string; code: string }

export type ChangelogEntry = {
  /** The short hash Changesets prefixes an entry with, when it has one. */
  commit?: string
  blocks: ChangelogBlock[]
}

export type ChangelogGroup = { title: string; entries: ChangelogEntry[] }

export type ChangelogRelease = {
  /** Semver, also the release's anchor on the page. */
  version: string
  groups: ChangelogGroup[]
}

const VERSION = /^## (\d+\.\d+\.\d+(?:-[\w.]+)?)$/
const COMMIT = /^([0-9a-f]{7,40}): /

/**
 * Parses the package's CHANGELOG.md as Changesets writes it: a title, a `##`
 * per version, a `###` per kind of change, and a bullet per changeset. Unlike
 * the day-by-day changelogs on the sibling sites, a changeset can run to
 * several paragraphs, a nested list and a fenced code block, all indented two
 * spaces under its bullet.
 *
 * Throws on anything else, so new syntax there fails the build rather than
 * rendering wrongly. Inline Markdown is left for the page.
 */
export function parseChangelog(markdown: string): ChangelogRelease[] {
  const releases: ChangelogRelease[] = []
  let code: { language: string; lines: string[] } | undefined
  let previousBlank = true

  for (const [i, line] of markdown.split("\n").entries()) {
    const release = releases.at(-1)
    const group = release?.groups.at(-1)
    const entry = group?.entries.at(-1)
    const block = entry?.blocks.at(-1)
    const fail = () => {
      throw new Error(`Unexpected line ${i + 1} in the changelog: ${line}`)
    }

    // Inside a fence, lines are kept verbatim (less the entry's indent) until
    // the closing fence.
    if (code) {
      if (line === "  ```") {
        entry?.blocks.push({
          kind: "code",
          language: code.language,
          code: code.lines.join("\n"),
        })
        code = undefined
      } else {
        code.lines.push(line.startsWith("  ") ? line.slice(2) : line)
      }
      previousBlank = false
      continue
    }

    const blank = line.trim() === ""
    if (blank || (i === 0 && line.startsWith("# "))) {
      previousBlank = true
      continue
    }

    const version = VERSION.exec(line)
    if (version?.[1]) {
      releases.push({ version: version[1], groups: [] })
    } else if (release && line.startsWith("### ")) {
      release.groups.push({ title: line.slice(4), entries: [] })
    } else if (group && line.startsWith("- ")) {
      const text = line.slice(2)
      const commit = COMMIT.exec(text)?.[1]
      group.entries.push({
        commit,
        blocks: [
          {
            kind: "paragraph",
            text: commit ? text.slice(commit.length + 2) : text,
          },
        ],
      })
    } else if (entry && line.startsWith("  ```")) {
      code = { language: line.slice(5), lines: [] }
    } else if (entry && line.startsWith("  - ")) {
      if (block?.kind === "list") block.items.push(line.slice(4))
      else entry.blocks.push({ kind: "list", items: [line.slice(4)] })
    } else if (
      block?.kind === "list" &&
      !previousBlank &&
      line.startsWith("    ") &&
      !line.startsWith("     ")
    ) {
      // A wrapped list item.
      block.items[block.items.length - 1] += ` ${line.slice(4)}`
    } else if (entry && line.startsWith("  ") && !line.startsWith("   ")) {
      if (block?.kind === "paragraph" && !previousBlank) {
        block.text += ` ${line.slice(2)}`
      } else {
        entry.blocks.push({ kind: "paragraph", text: line.slice(2) })
      }
    } else {
      fail()
    }
    previousBlank = false
  }

  if (code) throw new Error("Unclosed code fence in the changelog")
  return releases
}

export type InlinePart = {
  text: string
  code?: boolean
  bold?: boolean
  href?: string
}

/**
 * A tiny subset of Markdown for one paragraph of copy: `code`, **bold** and
 * [links](url). Anything else, including an unmatched backtick or bracket,
 * stays literal text. The sibling sites' `parseInline`, plus bold, which
 * Changesets entries use for **Breaking:**.
 */
export function parseInline(text: string): InlinePart[] {
  const parts: InlinePart[] = []
  const pattern = /\[([^\]]+)\]\(([^)\s]+)\)|`([^`]+)`|\*\*([^*]+)\*\*/g
  let last = 0
  for (const match of text.matchAll(pattern)) {
    const start = match.index
    if (start > last) parts.push({ text: text.slice(last, start) })
    const [whole, label, href, code, bold] = match
    if (label !== undefined && href !== undefined) {
      const isCode =
        label.length > 2 && label.startsWith("`") && label.endsWith("`")
      parts.push({
        text: isCode ? label.slice(1, -1) : label,
        code: isCode,
        href,
      })
    } else if (code !== undefined) {
      parts.push({ text: code, code: true })
    } else {
      parts.push({ text: bold ?? "", bold: true })
    }
    last = start + whole.length
  }
  if (last < text.length) parts.push({ text: text.slice(last) })
  return parts
}

// Fixed locale and time zone, so the prerendered and hydrated text match.
const dayFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
})

/** "2026-09-07T16:04:25.021Z" → "7 September 2026" */
export const formatDay = (iso: string) => dayFormat.format(new Date(iso))
