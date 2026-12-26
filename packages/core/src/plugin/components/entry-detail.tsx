import { clsx } from "clsx"
import { Search } from "lucide-react"
import { type ReactNode, useDeferredValue, useState } from "react"
import type { TagDescription } from "../../types"
import { getSearchTokens } from "../search"
import type { RtkQueryDevtoolsClasses } from "../theme"
import { JsonTree } from "./json-tree"

export interface DetailMetaRow {
  label: string
  value: ReactNode
}

export interface DetailJsonSection {
  label: string
  value: unknown
}

export interface EntryDetailProps {
  classes: RtkQueryDevtoolsClasses
  metaRows: DetailMetaRow[]
  tags?: TagDescription[]
  onTagClick?: (tag: TagDescription) => void
  jsonSections: DetailJsonSection[]
  /** Rendered between the tags and the JSON sections, e.g. request history. */
  extra?: ReactNode
  actions?: ReactNode
  /**
   * Identifies the entry shown. When it changes, the explorer search resets
   * to `initialSearch`, so a data search in the list carries into the detail
   * of each entry you open, while a term typed here stays with its entry.
   */
  searchKey?: string
  initialSearch?: string
}

export function EntryDetail({
  classes,
  metaRows,
  tags,
  onTagClick,
  jsonSections,
  extra,
  actions,
  searchKey,
  initialSearch = "",
}: EntryDetailProps) {
  const [search, setSearch] = useState(initialSearch)
  // Reset during render rather than in an effect, so the first paint of a
  // newly selected entry already shows its own search.
  // https://react.dev/learn/you-might-not-need-an-effect#adjusting-some-state-when-a-prop-changes
  const [searchFor, setSearchFor] = useState(searchKey)
  if (searchFor !== searchKey) {
    setSearchFor(searchKey)
    setSearch(initialSearch)
  }
  // The tree re-renders on every match change; typing stays responsive.
  const term = useDeferredValue(search.trim().toLowerCase())

  return (
    // Expanded under its list row, so there's no heading (the row above
    // shows it) and no scroll box of its own (the list it sits in scrolls).
    <div
      className={clsx(
        "rtkq:relative rtkq:box-border rtkq:border-b rtkq:border-l-2 rtkq:px-3 rtkq:pt-3",
        classes.border,
        classes.accentBorder
      )}
    >
      {actions && (
        // Pinned to the corner so they cost no height of their own. The first
        // meta rows (endpoint, type, request ID) are short enough to sit
        // beside them; anything long goes further down.
        <div className="rtkq:absolute rtkq:top-3 rtkq:right-3 rtkq:flex rtkq:gap-1.5">
          {actions}
        </div>
      )}

      <dl className="rtkq:grid rtkq:grid-cols-[max-content_1fr] rtkq:gap-x-3 rtkq:gap-y-1 rtkq:m-0 rtkq:mb-3 rtkq:text-xs">
        {metaRows.map((row) => (
          <MetaRowFragment key={row.label} row={row} classes={classes} />
        ))}
      </dl>

      {tags && tags.length > 0 && (
        <div className="rtkq:mb-3">
          <SectionLabel classes={classes}>Provided tags</SectionLabel>
          <div className="rtkq:flex rtkq:gap-1 rtkq:flex-wrap rtkq:mt-1">
            {tags.map((tag) => (
              <button
                key={`${tag.type}:${tag.id ?? ""}`}
                type="button"
                onClick={() => onTagClick?.(tag)}
                className={clsx(
                  "rtkq:px-2 rtkq:py-0.5 rtkq:rounded-full rtkq:border rtkq:bg-transparent rtkq:text-[10px] rtkq:font-mono",
                  classes.border,
                  classes.accent,
                  onTagClick ? "rtkq:cursor-pointer" : "rtkq:cursor-default"
                )}
              >
                {tag.type}
                {tag.id !== undefined ? `:${tag.id}` : ""}
              </button>
            ))}
          </div>
        </div>
      )}

      {extra}

      <ExplorerSearch classes={classes} value={search} onChange={setSearch} />

      {jsonSections.map((section) => {
        const matches =
          !term ||
          section.label.toLowerCase().includes(term) ||
          getSearchTokens(section.value).some((t) => t.includes(term))
        return (
          <div key={section.label} className="rtkq:mb-3">
            <SectionLabel classes={classes}>{section.label}</SectionLabel>
            <div
              className={clsx(
                "rtkq:mt-1 rtkq:rounded-md rtkq:border rtkq:p-1.5",
                classes.surface,
                classes.border
              )}
            >
              {matches ? (
                <JsonTree
                  // Remounting resets which nodes are expanded: a search opens
                  // the path to every match, and clearing it restores the
                  // default collapse state rather than leaving it all open.
                  key={term}
                  data={section.value}
                  classes={classes}
                  search={term || undefined}
                />
              ) : (
                <div
                  className={clsx(
                    "rtkq:px-1 rtkq:font-mono rtkq:text-xs",
                    classes.textMuted
                  )}
                >
                  No matches
                </div>
              )}
            </div>
          </div>
        )
      })}
    </div>
  )
}

function ExplorerSearch({
  classes,
  value,
  onChange,
}: {
  classes: RtkQueryDevtoolsClasses
  value: string
  onChange: (value: string) => void
}) {
  return (
    <div className="rtkq:relative rtkq:mb-3">
      <Search
        size={12}
        className={clsx(
          "rtkq:absolute rtkq:left-2 rtkq:top-1/2 rtkq:-translate-y-1/2 rtkq:pointer-events-none",
          classes.textMuted
        )}
      />
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape" && value) {
            // Clear the search rather than letting the shell treat Escape
            // as "close the panel".
            e.stopPropagation()
            onChange("")
          }
        }}
        placeholder="Search keys and values…"
        aria-label="Search keys and values"
        className={clsx(
          "rtkq:w-full rtkq:box-border rtkq:py-1 rtkq:pl-6 rtkq:pr-2 rtkq:rounded-md rtkq:border rtkq:text-xs rtkq:outline-none",
          classes.surface,
          classes.borderInput,
          classes.textPrimary
        )}
      />
    </div>
  )
}

function MetaRowFragment({
  row,
  classes,
}: {
  row: DetailMetaRow
  classes: RtkQueryDevtoolsClasses
}) {
  return (
    <>
      <dt className={clsx("rtkq:m-0", classes.textMuted)}>{row.label}</dt>
      <dd className={clsx("rtkq:m-0", classes.textPrimary)}>{row.value}</dd>
    </>
  )
}

function SectionLabel({
  classes,
  children,
}: {
  classes: RtkQueryDevtoolsClasses
  children: ReactNode
}) {
  return (
    <div
      className={clsx(
        "rtkq:text-[10px] rtkq:uppercase rtkq:tracking-wide rtkq:font-semibold",
        classes.textMuted
      )}
    >
      {children}
    </div>
  )
}
