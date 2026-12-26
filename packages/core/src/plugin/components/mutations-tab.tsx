import { useVirtualizer } from "@tanstack/react-virtual"
import {
  CheckCircle2,
  CircleSlash,
  Loader2,
  Trash2,
  XCircle,
} from "lucide-react"
import type { ComponentType, CSSProperties } from "react"
import { useMemo, useRef, useState } from "react"
import { removeMutationEntry } from "../../actions"
import type { DevtoolsRegistry } from "../../registry"
import { selectMutationEntries } from "../../selectors"
import type { DerivedQueryStatus, MutationEntry } from "../../types"
import { ALL_APIS, buildApiOptions } from "../all-apis"
import { formatDuration, formatRelativeTime, formatTimestamp } from "../format"
import {
  enumCodec,
  sortOrderCodec,
  usePersistentState,
} from "../hooks/use-persistent-state"
import {
  createSearchMatcher,
  getSearchTokens,
  SEARCH_MODES,
  SEARCH_SCOPES,
  type SearchMode,
  type SearchScope,
} from "../search"
import type { RtkQueryDevtoolsClasses } from "../theme"
import { EmptyState } from "./empty-state"
import { EntryDetail } from "./entry-detail"
import { EntryRow } from "./entry-row"
import { IconBadge } from "./status-badge"
import type { SelectOption, SortOrder } from "./toolbar"
import { Toolbar, ToolbarButton } from "./toolbar"

/**
 * Mutations don't have a meaningful "freshness", and reusing StatusBadge's
 * query vocabulary (fresh/inactive) here reads oddly for a one-shot
 * request, so this mirrors timeline-tab's OutcomeBadge pattern instead:
 * same color palette, mutation-appropriate labels.
 */
const MUTATION_STATUS_META: Record<
  MutationEntry["status"],
  {
    label: string
    icon: ComponentType<{ size?: number; style?: CSSProperties }>
    spin?: boolean
    palette: DerivedQueryStatus
  }
> = {
  pending: { label: "Pending", icon: Loader2, spin: true, palette: "fetching" },
  fulfilled: { label: "Fulfilled", icon: CheckCircle2, palette: "fresh" },
  rejected: { label: "Error", icon: XCircle, palette: "error" },
  uninitialized: {
    label: "Uninitialized",
    icon: CircleSlash,
    palette: "uninitialized",
  },
}

function MutationStatusBadge({
  status,
  classes,
}: {
  status: MutationEntry["status"]
  classes: RtkQueryDevtoolsClasses
}) {
  const meta = MUTATION_STATUS_META[status]
  const palette = classes.status[meta.palette]
  return (
    <IconBadge
      icon={meta.icon}
      label={meta.label}
      palette={palette.badge}
      spin={meta.spin}
    />
  )
}

const SORT_KEYS = ["updated", "endpoint", "status"] as const
type SortKey = (typeof SORT_KEYS)[number]

/** Mirrors the query list's ordering: pending first, then error, then settled. */
const MUTATION_STATUS_SEVERITY: Record<MutationEntry["status"], number> = {
  pending: 0,
  rejected: 1,
  fulfilled: 2,
  uninitialized: 3,
}

/** Ascending, like `compareQueries`. See the note there on Asc/Desc. */
function compareMutations(
  a: MutationEntry,
  b: MutationEntry,
  sort: SortKey
): number {
  if (sort === "endpoint") return a.endpointName.localeCompare(b.endpointName)
  if (sort === "status") {
    return (
      MUTATION_STATUS_SEVERITY[a.status] - MUTATION_STATUS_SEVERITY[b.status]
    )
  }
  return (a.startedTimeStamp ?? 0) - (b.startedTimeStamp ?? 0)
}

export interface MutationsTabProps {
  classes: RtkQueryDevtoolsClasses
  registry: DevtoolsRegistry
  state: unknown
  reducerPaths: string[]
  activeApi: string
  onApiChange: (reducerPath: string) => void
}

const SEARCH_PLACEHOLDERS: Record<SearchScope, string> = {
  key: "Search endpoint…",
  data: "Search args, data or error…",
  all: "Search endpoint, args, data or error…",
}

const SEARCH_SCOPE_DESCRIPTIONS: Record<SearchScope, string> = {
  key: "Filter mutations by endpoint or request ID",
  data: "Filter mutations by args, data or error",
  all: "Filter mutations by endpoint, request ID, args, data or error",
}

export function MutationsTab({
  classes,
  registry,
  state,
  reducerPaths,
  activeApi,
  onApiChange,
}: MutationsTabProps) {
  const [search, setSearch] = usePersistentState("mutations.search", "")
  const [sort, setSort] = usePersistentState<SortKey>(
    "mutations.sort",
    "updated",
    enumCodec(SORT_KEYS)
  )
  const [sortOrder, setSortOrder] = usePersistentState<SortOrder>(
    "mutations.sortOrder",
    -1,
    sortOrderCodec
  )
  const [searchMode, setSearchMode] = usePersistentState<SearchMode>(
    "mutations.searchMode",
    "fuzzy",
    enumCodec(SEARCH_MODES)
  )
  const [searchScope, setSearchScope] = usePersistentState<SearchScope>(
    "mutations.searchScope",
    "key",
    enumCodec(SEARCH_SCOPES)
  )
  const [selectedKey, setSelectedKey] = useState<string | undefined>(undefined)

  const isAllApis = activeApi === ALL_APIS
  const allEntries = useMemo(() => {
    if (isAllApis) {
      return reducerPaths.flatMap((path) => selectMutationEntries(state, path))
    }
    return activeApi ? selectMutationEntries(state, activeApi) : []
  }, [state, activeApi, isAllApis, reducerPaths])

  // Memoized so a regex is compiled once per query change, not once per row.
  const matcher = useMemo(
    () => createSearchMatcher(search, searchMode),
    [search, searchMode]
  )
  // Args live on the timeline, not the substate (see `mutationEvent` below).
  // Rebuilt each render for the same reason that lookup isn't memoized; it
  // only runs while a data search is active, over at most 500 events.
  const searchesData = !matcher.empty && searchScope !== "key"
  const argsByRequestId = new Map<string, unknown>()
  if (searchesData) {
    for (const e of registry.getTimeline()) {
      if (e.kind === "mutation")
        argsByRequestId.set(e.requestId, e.originalArgs)
    }
  }
  const filtered = matcher.empty
    ? allEntries
    : allEntries.filter(
        (e) =>
          (searchScope !== "data" &&
            matcher.matches(e.endpointName, e.requestId)) ||
          (searchesData &&
            (matcher.matchesTokens(
              getSearchTokens(argsByRequestId.get(e.requestId))
            ) ||
              matcher.matchesTokens(getSearchTokens(e.data)) ||
              matcher.matchesTokens(getSearchTokens(e.error))))
      )

  const sorted = useMemo(
    () => filtered.toSorted((a, b) => compareMutations(a, b, sort) * sortOrder),
    [filtered, sort, sortOrder]
  )

  const selected = sorted.find((e) => e.cacheKey === selectedKey)

  // RTK's mutation substate doesn't retain the args, so they're recovered from
  // the timeline. Keyed on the *event's* existence rather than on its
  // `originalArgs` being defined, since a no-arg mutation legitimately has
  // `undefined` args, and should still show an Arguments section.
  //
  // Deliberately not memoized, matching timeline-tab: the registry mutates
  // timeline events in place on settle, so a memo keyed on entry identity
  // could hold a stale miss. Scanning at most `maxTimelineEntries` (500) for
  // the single selected row isn't worth guarding.
  const mutationEvent = selected
    ? registry
        .getTimeline()
        .find(
          (e) => e.kind === "mutation" && e.requestId === selected.requestId
        )
    : undefined

  const parentRef = useRef<HTMLDivElement>(null)
  const virtualizer = useVirtualizer({
    count: sorted.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => 40,
    // Rows are measured, not fixed: the selected one carries its detail.
    getItemKey: (index) => sorted[index]?.cacheKey ?? index,
    overscan: 10,
  })

  const apiOptions: SelectOption[] = buildApiOptions(reducerPaths)

  const detail = selected && (
    <EntryDetail
      classes={classes}
      searchKey={selected.cacheKey}
      initialSearch={
        searchScope !== "key" && searchMode === "fuzzy" ? search : undefined
      }
      metaRows={[
        { label: "Request ID", value: selected.requestId },
        {
          label: "Started",
          value: selected.startedTimeStamp
            ? new Date(selected.startedTimeStamp).toLocaleTimeString()
            : "—",
        },
        {
          label: "Fulfilled",
          value: selected.fulfilledTimeStamp
            ? `${new Date(selected.fulfilledTimeStamp).toLocaleTimeString()} (${formatRelativeTime(selected.fulfilledTimeStamp)})`
            : "—",
        },
        {
          label: "Duration",
          value:
            selected.startedTimeStamp !== undefined &&
            selected.fulfilledTimeStamp !== undefined
              ? formatDuration(
                  selected.fulfilledTimeStamp - selected.startedTimeStamp
                )
              : "—",
        },
      ]}
      jsonSections={[
        ...(mutationEvent
          ? [
              {
                label: "Arguments",
                value: mutationEvent.originalArgs,
              },
            ]
          : []),
        { label: "Data", value: selected.data },
        ...(selected.error !== undefined
          ? [{ label: "Error", value: selected.error }]
          : []),
        { label: "Mutation entry", value: selected },
      ]}
      actions={
        <ToolbarButton
          classes={classes}
          icon={Trash2}
          variant="danger"
          onClick={() => {
            removeMutationEntry(registry, selected.reducerPath, selected)
            setSelectedKey(undefined)
          }}
        >
          Remove
        </ToolbarButton>
      }
    />
  )

  return (
    <div className="rtkq:flex rtkq:h-full rtkq:flex-col">
      <Toolbar
        classes={classes}
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder={SEARCH_PLACEHOLDERS[searchScope]}
        searchScope={searchScope}
        onSearchScopeChange={setSearchScope}
        searchScopeDescriptions={SEARCH_SCOPE_DESCRIPTIONS}
        apiOptions={apiOptions}
        activeApi={activeApi}
        onApiChange={onApiChange}
        sortOptions={
          [
            { value: "updated", label: "Sort: updated" },
            { value: "endpoint", label: "Sort: endpoint" },
            { value: "status", label: "Sort: status" },
          ] satisfies SelectOption[]
        }
        sortValue={sort}
        onSortChange={(v) => setSort(v as SortKey)}
        sortOrder={sortOrder}
        onSortOrderChange={setSortOrder}
        searchMode={searchMode}
        onSearchModeChange={setSearchMode}
        searchInvalid={matcher.invalid}
      />

      <div className="rtkq:flex rtkq:flex-1 rtkq:min-h-0">
        <div
          ref={parentRef}
          className="rtkq:flex-1 rtkq:min-w-0 rtkq:overflow-y-auto"
        >
          {sorted.length === 0 ? (
            <EmptyState
              classes={classes}
              title="No mutations yet"
              subtitle="Triggered mutations will appear here."
            />
          ) : (
            <div
              style={{
                height: virtualizer.getTotalSize(),
                position: "relative",
              }}
            >
              {virtualizer.getVirtualItems().map((row) => {
                const entry = sorted[row.index]
                if (!entry) return null
                const isSelected = entry === selected
                return (
                  <div
                    key={entry.cacheKey}
                    data-index={row.index}
                    ref={virtualizer.measureElement}
                    style={{
                      position: "absolute",
                      top: 0,
                      left: 0,
                      width: "100%",
                      transform: `translateY(${row.start}px)`,
                    }}
                  >
                    <MutationRow
                      classes={classes}
                      entry={entry}
                      showApi={isAllApis}
                      selected={isSelected}
                      onSelect={() =>
                        setSelectedKey(isSelected ? undefined : entry.cacheKey)
                      }
                    />
                    {isSelected && detail}
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

function MutationRow({
  classes,
  entry,
  showApi,
  selected,
  onSelect,
}: {
  classes: RtkQueryDevtoolsClasses
  entry: MutationEntry
  showApi: boolean
  selected: boolean
  onSelect: () => void
}) {
  const durationMs =
    entry.startedTimeStamp !== undefined &&
    entry.fulfilledTimeStamp !== undefined
      ? entry.fulfilledTimeStamp - entry.startedTimeStamp
      : undefined
  return (
    <EntryRow
      classes={classes}
      selected={selected}
      expanded={selected}
      onSelect={onSelect}
      statusNode={
        <MutationStatusBadge status={entry.status} classes={classes} />
      }
      apiLabel={showApi ? entry.reducerPath : undefined}
      title={entry.endpointName}
      subtitle={entry.requestId}
      timestamp={formatTimestamp(entry.fulfilledTimeStamp)}
      duration={formatDuration(durationMs)}
    />
  )
}
