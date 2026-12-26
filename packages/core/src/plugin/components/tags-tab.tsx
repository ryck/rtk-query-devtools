import { clsx } from "clsx"
import {
  Check,
  ChevronDown,
  ChevronRight,
  RotateCw,
  Tag as TagIcon,
} from "lucide-react"
import { useVirtualizer } from "@tanstack/react-virtual"
import { useEffect, useMemo, useRef, useState } from "react"
import { invalidateTags } from "../../actions"
import type { DevtoolsRegistry } from "../../registry"
import {
  NO_TAG_ID,
  selectInvalidatedBy,
  selectTagGroups,
} from "../../selectors"
import type { TagDescription, TagGroup, TagGroupEntry } from "../../types"
import { ALL_APIS, buildApiOptions } from "../all-apis"
import { enumCodec, usePersistentState } from "../hooks/use-persistent-state"
import { useActionReporter } from "../notices"
import { createSearchMatcher, SEARCH_MODES, type SearchMode } from "../search"
import type { RtkQueryDevtoolsClasses } from "../theme"
import { EmptyState } from "./empty-state"
import type { SelectOption } from "./toolbar"
import { Toolbar, ToolbarButton } from "./toolbar"

/** A `TagGroup` tagged with the api it came from, so All-APIs mode can merge groups from different apis without colliding same-named tag types. */
interface ApiTagGroup extends TagGroup {
  reducerPath: string
}

/** Groups from different apis can share a tag type name, so the render key (not the expand state, which stays keyed by type alone) disambiguates on api+type. */
function groupKey(group: ApiTagGroup): string {
  return `${group.reducerPath}:${group.tagType}`
}

export interface TagsTabProps {
  classes: RtkQueryDevtoolsClasses
  registry: DevtoolsRegistry
  state: unknown
  reducerPaths: string[]
  activeApi: string
  onApiChange: (reducerPath: string) => void
  onNavigateToQuery: (queryCacheKey: string, reducerPath: string) => void
  /** Seeds the search box. Pass the tag type when navigating here from a tag chip elsewhere. */
  initialSearch?: string
}

type TagListRow =
  | { kind: "group"; group: ApiTagGroup }
  | { kind: "tag"; group: ApiTagGroup; entry: TagGroupEntry }

function rowKey(row: TagListRow): string {
  return row.kind === "group"
    ? `group:${groupKey(row.group)}`
    : `tag:${groupKey(row.group)}:${row.entry.id}`
}

/** RTK files a tag provided without an id under a sentinel; the tag itself has none. */
function tagFor(group: ApiTagGroup, id: string): TagDescription {
  return id === NO_TAG_ID
    ? { type: group.tagType }
    : { type: group.tagType, id }
}

export function TagsTab({
  classes,
  registry,
  state,
  reducerPaths,
  activeApi,
  onApiChange,
  onNavigateToQuery,
  initialSearch,
}: TagsTabProps) {
  const reporter = useActionReporter()
  // Deliberately *not* persisted, unlike the other tabs: this box is seeded by
  // cross-tab navigation (a tag chip in the query detail remounts this tab with
  // `initialSearch`), and a restored value would silently override that.
  const [search, setSearch] = useState(initialSearch ?? "")
  const [searchMode, setSearchMode] = usePersistentState<SearchMode>(
    "tags.searchMode",
    "fuzzy",
    enumCodec(SEARCH_MODES)
  )
  const [expanded, setExpanded] = useState<Set<string>>(
    initialSearch ? new Set([initialSearch]) : new Set()
  )

  // Invalidating tags only *marks* matching queries stale — RTK Query only
  // actually refetches ones with an active subscriber, so clicking these
  // buttons can otherwise look like nothing happened. This shows a brief
  // "Invalidated" confirmation so the click is never silent, regardless of
  // whether anything was actively subscribed to refetch.
  const [feedbackKey, setFeedbackKey] = useState<string | null>(null)
  const feedbackTimeoutRef = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(feedbackTimeoutRef.current), [])
  const flashFeedback = (key: string) => {
    clearTimeout(feedbackTimeoutRef.current)
    setFeedbackKey(key)
    feedbackTimeoutRef.current = setTimeout(() => setFeedbackKey(null), 1200)
  }

  const isAllApis = activeApi === ALL_APIS
  const groups: ApiTagGroup[] = useMemo(() => {
    const tagGroup = (g: TagGroup, reducerPath: string): ApiTagGroup => ({
      tagType: g.tagType,
      entries: g.entries,
      reducerPath,
    })
    if (isAllApis) {
      return reducerPaths.flatMap((path) =>
        selectTagGroups(state, path).map((g) => tagGroup(g, path))
      )
    }
    return activeApi
      ? selectTagGroups(state, activeApi).map((g) => tagGroup(g, activeApi))
      : []
  }, [state, activeApi, isAllApis, reducerPaths])

  // Memoized so a regex is compiled once per query change, not once per row.
  const matcher = useMemo(
    () => createSearchMatcher(search, searchMode),
    [search, searchMode]
  )
  const filtered = useMemo(() => {
    if (!search.trim()) return groups
    return groups
      .map((g) => ({
        ...g,
        entries: g.entries.filter((e) =>
          matcher.matches(`${g.tagType}:${e.id}`)
        ),
      }))
      .filter((g) => g.entries.length > 0 || matcher.matches(g.tagType))
  }, [groups, search, matcher])

  const apiOptions: SelectOption[] = buildApiOptions(reducerPaths)

  // One flat list of group headers and, under expanded groups, their tags,
  // so the whole tab virtualizes like the others.
  const rows: TagListRow[] = []
  for (const group of filtered) {
    rows.push({ kind: "group", group })
    if (!expanded.has(group.tagType)) continue
    for (const entry of group.entries) rows.push({ kind: "tag", group, entry })
  }
  const parentRef = useRef<HTMLDivElement>(null)
  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => parentRef.current,
    estimateSize: (index) => (rows[index]?.kind === "tag" ? 32 : 34),
    getItemKey: (index) => {
      const row = rows[index]
      return row ? rowKey(row) : index
    },
    overscan: 10,
  })

  // What RTK would invalidate for a tag: `id` undefined means the whole type.
  // Only computed for rows on screen, since the list is virtualized.
  const invalidatedBy = (group: ApiTagGroup, id: string | undefined) =>
    selectInvalidatedBy(
      state,
      group.reducerPath,
      [id === undefined ? { type: group.tagType } : tagFor(group, id)],
      registry.getApi(group.reducerPath)
    )

  const toggle = (tagType: string) =>
    setExpanded((prev) => {
      const next = new Set(prev)
      if (next.has(tagType)) next.delete(tagType)
      else next.add(tagType)
      return next
    })

  return (
    <div className="rtkq:flex rtkq:h-full rtkq:flex-col">
      <Toolbar
        classes={classes}
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search tag type or id…"
        apiOptions={apiOptions}
        activeApi={activeApi}
        onApiChange={onApiChange}
        searchMode={searchMode}
        onSearchModeChange={setSearchMode}
        searchInvalid={matcher.invalid}
      />
      <div ref={parentRef} className="rtkq:flex-1 rtkq:overflow-y-auto">
        {rows.length === 0 ? (
          <EmptyState
            classes={classes}
            title="No provided tags"
            subtitle="Tags appear here once your queries provide cache tags."
          />
        ) : (
          <div
            style={{ height: virtualizer.getTotalSize(), position: "relative" }}
          >
            {virtualizer.getVirtualItems().map((item) => {
              const row = rows[item.index]
              if (!row) return null
              return (
                <div
                  key={rowKey(row)}
                  data-index={item.index}
                  ref={virtualizer.measureElement}
                  style={{
                    position: "absolute",
                    top: 0,
                    left: 0,
                    width: "100%",
                    transform: `translateY(${item.start}px)`,
                  }}
                >
                  {row.kind === "group" ? (
                    <GroupRow
                      classes={classes}
                      group={row.group}
                      expanded={expanded.has(row.group.tagType)}
                      showApi={isAllApis}
                      queryCount={invalidatedBy(row.group, undefined).length}
                      feedback={feedbackKey === `all:${groupKey(row.group)}`}
                      onToggle={() => toggle(row.group.tagType)}
                      onInvalidate={() => {
                        reporter.run("Invalidate", () =>
                          invalidateTags(registry, row.group.reducerPath, [
                            { type: row.group.tagType },
                          ])
                        )
                        flashFeedback(`all:${groupKey(row.group)}`)
                      }}
                    />
                  ) : (
                    <TagRow
                      classes={classes}
                      group={row.group}
                      entry={row.entry}
                      invalidated={invalidatedBy(row.group, row.entry.id)}
                      feedback={
                        feedbackKey ===
                        `id:${groupKey(row.group)}:${row.entry.id}`
                      }
                      onInvalidate={() => {
                        reporter.run("Invalidate", () =>
                          invalidateTags(registry, row.group.reducerPath, [
                            tagFor(row.group, row.entry.id),
                          ])
                        )
                        flashFeedback(
                          `id:${groupKey(row.group)}:${row.entry.id}`
                        )
                      }}
                      onNavigateToQuery={(key) =>
                        onNavigateToQuery(key, row.group.reducerPath)
                      }
                    />
                  )}
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}

const INVALIDATE_TITLE =
  "Marks these queries as stale; only queries with an active subscriber refetch immediately, others refetch next time they're subscribed."

function GroupRow({
  classes,
  group,
  expanded,
  showApi,
  queryCount,
  feedback,
  onToggle,
  onInvalidate,
}: {
  classes: RtkQueryDevtoolsClasses
  group: ApiTagGroup
  expanded: boolean
  showApi: boolean
  queryCount: number
  feedback: boolean
  onToggle: () => void
  onInvalidate: () => void
}) {
  return (
    <div
      className={clsx(
        "rtkq:flex rtkq:items-center rtkq:gap-1.5 rtkq:border-b rtkq:px-3 rtkq:py-1.5",
        classes.border,
        classes.surfaceHover
      )}
    >
      <div
        role="button"
        tabIndex={0}
        aria-expanded={expanded}
        onClick={onToggle}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault()
            onToggle()
          }
        }}
        className="rtkq:flex rtkq:flex-1 rtkq:min-w-0 rtkq:items-center rtkq:gap-1.5 rtkq:cursor-pointer"
      >
        <span className={classes.textMuted}>
          {expanded ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
        </span>
        <TagIcon size={12} className={classes.accent} />
        {showApi && (
          <span
            title={group.reducerPath}
            className={clsx(
              "rtkq:w-20 rtkq:shrink-0 rtkq:truncate rtkq:rounded rtkq:border rtkq:px-1 rtkq:py-0.5 rtkq:text-center rtkq:font-mono rtkq:text-[9px]",
              classes.border,
              classes.textMuted
            )}
          >
            {group.reducerPath}
          </span>
        )}
        <span
          className={clsx(
            "rtkq:text-xs rtkq:font-semibold rtkq:truncate",
            classes.textPrimary
          )}
        >
          {group.tagType}
        </span>
        <span
          className={clsx("rtkq:text-[10px] rtkq:shrink-0", classes.textMuted)}
        >
          {group.entries.length} id{group.entries.length === 1 ? "" : "s"} ·{" "}
          {queryCount} quer{queryCount === 1 ? "y" : "ies"}
        </span>
      </div>
      <ToolbarButton
        classes={classes}
        icon={feedback ? Check : RotateCw}
        variant={feedback ? "success" : "warning"}
        title={`Invalidates the ${group.tagType} type: every query providing it, whatever the id. ${INVALIDATE_TITLE}`}
        onClick={onInvalidate}
      >
        {feedback ? "Invalidated" : "Invalidate all"}
      </ToolbarButton>
    </div>
  )
}

function TagRow({
  classes,
  group,
  entry,
  invalidated,
  feedback,
  onInvalidate,
  onNavigateToQuery,
}: {
  classes: RtkQueryDevtoolsClasses
  group: ApiTagGroup
  entry: TagGroupEntry
  invalidated: string[]
  feedback: boolean
  onInvalidate: () => void
  onNavigateToQuery: (queryCacheKey: string) => void
}) {
  const withoutId = entry.id === NO_TAG_ID
  return (
    <div
      role="group"
      aria-label={`${group.tagType}${withoutId ? "" : `:${entry.id}`}`}
      className={clsx(
        "rtkq:border-b rtkq:py-1 rtkq:pr-3 rtkq:pl-8",
        classes.border
      )}
    >
      <div className="rtkq:flex rtkq:items-center rtkq:gap-2">
        <span
          className={clsx(
            "rtkq:w-24 rtkq:shrink-0 rtkq:truncate rtkq:font-mono rtkq:text-[11px]",
            classes.textSecondary
          )}
          title={withoutId ? undefined : String(entry.id)}
        >
          id: {withoutId ? "none" : entry.id}
        </span>
        {/* What invalidating this tag hits, which for a tag without an id is
            every query of the type, not only the ones filed under "none". */}
        <div className="rtkq:flex rtkq:min-w-0 rtkq:flex-1 rtkq:flex-wrap rtkq:items-center rtkq:gap-1">
          <span
            className={clsx(
              "rtkq:text-[10px]",
              withoutId ? classes.textMuted : "rtkq:sr-only"
            )}
          >
            {withoutId ? `every ${group.tagType} query:` : "invalidates"}
          </span>
          {invalidated.map((key) => (
            <button
              key={key}
              type="button"
              title={key}
              onClick={() => onNavigateToQuery(key)}
              className={clsx(
                "rtkq:max-w-[220px] rtkq:cursor-pointer rtkq:truncate rtkq:rounded rtkq:border rtkq:bg-transparent rtkq:px-1.5 rtkq:py-0.5 rtkq:font-mono rtkq:text-[10px]",
                classes.border,
                classes.textMuted
              )}
            >
              {key}
            </button>
          ))}
        </div>
        <ToolbarButton
          classes={classes}
          icon={feedback ? Check : RotateCw}
          variant={feedback ? "success" : "warning"}
          title={
            withoutId
              ? `A ${group.tagType} tag without an id invalidates every query providing ${group.tagType}, not only these. ${INVALIDATE_TITLE}`
              : INVALIDATE_TITLE
          }
          onClick={onInvalidate}
        >
          {feedback ? "Invalidated" : "Invalidate"}
        </ToolbarButton>
      </div>
    </div>
  )
}
