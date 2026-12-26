import { describe, expect, it } from "vitest"
import markdown from "../../../../packages/core/CHANGELOG.md?raw"
import pkg from "../../../../packages/core/package.json"
import { formatDay, parseChangelog, parseInline } from "./changelog"

describe("parseChangelog", () => {
  it("parses versions, groups, commits and multi-block entries", () => {
    const source = [
      "# rtk-query-devtools",
      "",
      "## 1.2.0",
      "",
      "### Minor Changes",
      "",
      "- abc1234: First line",
      "  wraps here.",
      "",
      "  Second paragraph.",
      "",
      "  - item one",
      "    continues",
      "  - item two",
      "",
      "  ```diff",
      "  - old",
      "  + new",
      "  ```",
      "",
      "- No commit.",
    ].join("\n")
    expect(parseChangelog(source)).toEqual([
      {
        version: "1.2.0",
        groups: [
          {
            title: "Minor Changes",
            entries: [
              {
                commit: "abc1234",
                blocks: [
                  { kind: "paragraph", text: "First line wraps here." },
                  { kind: "paragraph", text: "Second paragraph." },
                  { kind: "list", items: ["item one continues", "item two"] },
                  { kind: "code", language: "diff", code: "- old\n+ new" },
                ],
              },
              {
                commit: undefined,
                blocks: [{ kind: "paragraph", text: "No commit." }],
              },
            ],
          },
        ],
      },
    ])
  })

  it.each([
    ["a bullet outside a group", "## 1.0.0\n- a"],
    ["a heading that isn't a version", "## Unreleased"],
    ["a deeper indent", "## 1.0.0\n### Patch Changes\n- a\n      b"],
    ["a table", "| a | b |"],
  ])("throws on %s", (_, source) => {
    expect(() => parseChangelog(source)).toThrow(/Unexpected line/)
  })

  it("throws on an unclosed fence", () => {
    expect(() =>
      parseChangelog("## 1.0.0\n### Patch Changes\n- a\n  ```ts\n  x")
    ).toThrow(/Unclosed/)
  })
})

describe("the package's changelog", () => {
  const releases = parseChangelog(markdown)

  it("parses, newest first, with unique versions for the page anchors", () => {
    expect(releases.length).toBeGreaterThan(0)
    const versions = releases.map((r) => r.version)
    expect(new Set(versions).size).toBe(versions.length)
    // Changesets bumps both together, so a mismatch means a hand edit.
    expect(versions[0]).toBe(pkg.version)
  })

  it("has no empty releases or groups", () => {
    for (const release of releases) {
      expect(release.groups.length).toBeGreaterThan(0)
      for (const group of release.groups)
        expect(group.entries.length).toBeGreaterThan(0)
    }
  })
})

describe("parseInline", () => {
  it("splits code, bold and links out of plain text", () => {
    expect(
      parseInline("**Breaking:** use [`x`](https://e.com) and `y`.")
    ).toEqual([
      { text: "Breaking:", bold: true },
      { text: " use " },
      { text: "x", code: true, href: "https://e.com" },
      { text: " and " },
      { text: "y", code: true },
      { text: "." },
    ])
  })
})

describe("formatDay", () => {
  it("formats in UTC, so prerender and hydration agree", () => {
    expect(formatDay("2026-09-07T23:30:00.000Z")).toBe("7 September 2026")
  })
})
