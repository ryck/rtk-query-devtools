import { useVirtualizer } from "@tanstack/react-virtual"
import { clsx } from "clsx"
import {
  CircleAlert,
  Eye,
  EyeOff,
  Loader2,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Trash2,
  Wifi,
  WifiOff,
} from "lucide-react"
import { useEffect, useMemo, useRef } from "react"
import {
  invalidateTags,
  refetch,
  removeQueryEntry,
  resetApiState,
  restoreSimulation,
  setFocused,
  setOnline,
  simulate,
} from "../../actions"
import type { DevtoolsRegistry } from "../../registry"
import type { ApiHealth } from "../../selectors"
import type {
  DerivedQueryStatus,
  QueryEntry,
  SimulationKind,
  SimulationResult,
  TagDescription,
  TimelineEvent,
} from "../../types"
import { ALL_APIS, buildApiOptions } from "../all-apis"
import {
  formatDuration,
  formatQueryCacheKey,
  formatRelativeTime,
  formatTimestamp,
} from "../format"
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
import { useActionReporter } from "../notices"
import type { RtkQueryDevtoolsClasses } from "../theme"
import { ApiHealthPanel } from "./api-health"
import { EmptyState } from "./empty-state"
import { EntryDetail } from "./entry-detail"
import { EntryEvents } from "./entry-events"
import { EntryRow } from "./entry-row"
import { PollingPill, SimulatedPill, StatusBadge } from "./status-badge"
import { Toolbar, ToolbarButton } from "./toolbar"
import type { SelectOption, SortOrder } from "./toolbar"

/** Why a simulation didn't start, for the notice. The buttons rule most out. */
const SIMULATION_REFUSED: Record<
  Extract<SimulationResult, { ok: false }>["reason"],
  string
> = {
  "api-not-registered":
    "Pass `apis: [api]` to createRtkQueryDevtools() to enable simulation.",
  "not-settled": "Wait for the request in flight to settle.",
  "already-simulated": "Restore the current simulation first.",
  "not-found": "The entry is no longer in the cache.",
}

const STATUS_SEVERITY: Record<DerivedQueryStatus, number> = {
  error: 0,
  fetching: 1,
  fresh: 2,
  inactive: 3,
  uninitialized: 4,
}

const SORT_KEYS = ["updated", "endpoint", "status"] as const
type SortKey = (typeof SORT_KEYS)[number]

/**
 * Comparators are written **ascending** so the Asc/Desc toggle means what it
 * says. The default order is descending, which for the default `updated` key
 * is most-recently-updated first.
 */
function compareQueries(a: QueryEntry, b: QueryEntry, sort: SortKey): number {
  if (sort === "endpoint") return a.queryCacheKey.localeCompare(b.queryCacheKey)
  if (sort === "status")
    return STATUS_SEVERITY[a.derivedStatus] - STATUS_SEVERITY[b.derivedStatus]
  const aTime = a.fulfilledTimeStamp ?? a.startedTimeStamp ?? 0
  const bTime = b.fulfilledTimeStamp ?? b.startedTimeStamp ?? 0
  return aTime - bTime
}

export interface QueriesTabProps {
  classes: RtkQueryDevtoolsClasses
  registry: DevtoolsRegistry
  entries: QueryEntry[]
  reducerPaths: string[]
  activeApi: string
  onApiChange: (reducerPath: string) => void
  onSelectTag: (tag: TagDescription) => void
  selectedKey: string | undefined
  onSelectKey: (key: string | undefined) => void
  activeStatuses: Set<DerivedQueryStatus>
  /** Global RTK Query online/focus state, read from the active api's config. */
  environment: { online: boolean; focused: boolean }
  /** One entry per api: one in single-api mode, one per registered api in All APIs mode. */
  apiHealth: ApiHealth[]
}

/** A collapsed row; expanded ones are measured. */
const ROW_HEIGHT = 46

const SEARCH_PLACEHOLDERS: Record<SearchScope, string> = {
  key: "Search endpoint or args…",
  data: "Search data or error…",
  all: "Search endpoint, args, data or error…",
}

const SEARCH_SCOPE_DESCRIPTIONS: Record<SearchScope, string> = {
  key: "Filter queries by endpoint or args",
  data: "Filter queries by data or error",
  all: "Filter queries by endpoint, args, data or error",
}

export function QueriesTab({
  classes,
  registry,
  entries,
  reducerPaths,
  activeApi,
  onApiChange,
  onSelectTag,
  selectedKey,
  onSelectKey,
  activeStatuses,
  environment,
  apiHealth,
}: QueriesTabProps) {
  const reporter = useActionReporter()
  const [search, setSearch] = usePersistentState("queries.search", "")
  const [sort, setSort] = usePersistentState<SortKey>(
    "queries.sort",
    "updated",
    enumCodec(SORT_KEYS)
  )
  const [sortOrder, setSortOrder] = usePersistentState<SortOrder>(
    "queries.sortOrder",
    -1,
    sortOrderCodec
  )
  const [searchMode, setSearchMode] = usePersistentState<SearchMode>(
    "queries.searchMode",
    "fuzzy",
    enumCodec(SEARCH_MODES)
  )
  const [searchScope, setSearchScope] = usePersistentState<SearchScope>(
    "queries.searchScope",
    "key",
    enumCodec(SEARCH_SCOPES)
  )

  // Memoized so a regex is compiled once per query change, not once per row.
  const matcher = useMemo(
    () => createSearchMatcher(search, searchMode),
    [search, searchMode]
  )
  const searched = useMemo(() => {
    if (matcher.empty) return entries
    return entries.filter(
      (e) =>
        (searchScope !== "data" &&
          matcher.matches(e.endpointName, e.queryCacheKey)) ||
        (searchScope !== "key" &&
          (matcher.matchesTokens(getSearchTokens(e.data)) ||
            matcher.matchesTokens(getSearchTokens(e.error))))
    )
  }, [entries, matcher, searchScope])

  const filtered = useMemo(() => {
    if (activeStatuses.size === 0) return searched
    return searched.filter((e) => activeStatuses.has(e.derivedStatus))
  }, [searched, activeStatuses])

  const sorted = useMemo(
    () => filtered.toSorted((a, b) => compareQueries(a, b, sort) * sortOrder),
    [filtered, sort, sortOrder]
  )

  const selected = sorted.find((e) => e.queryCacheKey === selectedKey)

  // Every request that targeted this cache entry, newest first. Deliberately
  // unmemoized, matching timeline-tab: the registry mutates events in place on
  // settle, so an identity-keyed memo could hold a stale result. Scanning at
  // most `maxTimelineEntries` (500) for the one selected row is cheap.
  const eventsForSelected = selected
    ? registry
        .getTimeline()
        .filter((e) => e.queryCacheKey === selected.queryCacheKey)
        .toReversed()
    : []

  const parentRef = useRef<HTMLDivElement>(null)
  const virtualizer = useVirtualizer({
    count: sorted.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => ROW_HEIGHT,
    // Rows are measured, not fixed: the selected one carries its detail.
    getItemKey: (index) => sorted[index]?.queryCacheKey ?? index,
    overscan: 10,
  })

  // A selection can arrive from another tab (a tag's query, say) for a row
  // that's scrolled out of view. Keyed on the selection alone, so the list
  // doesn't jump back to it every time the cache updates. The list is read
  // through a ref, updated in an effect declared first rather than during
  // render (see usePersistentState for why).
  const sortedRef = useRef(sorted)
  useEffect(() => {
    sortedRef.current = sorted
  })
  useEffect(() => {
    const index = sortedRef.current.findIndex(
      (e) => e.queryCacheKey === selectedKey
    )
    const scroller = parentRef.current
    const item = virtualizer.measurementsCache[index]
    if (!scroller || !item) return
    // Only when the row itself is out of view, and then to the top. Not
    // `align: "auto"`: an expanded row is usually taller than the viewport,
    // and "auto" would line up its bottom, scrolling the row's own header
    // out of sight.
    const top = scroller.scrollTop
    const rowVisible =
      item.start >= top &&
      item.start + ROW_HEIGHT <= top + scroller.clientHeight
    if (!rowVisible) virtualizer.scrollToIndex(index, { align: "start" })
  }, [selectedKey, virtualizer])

  const apiOptions: SelectOption[] = buildApiOptions(reducerPaths)
  const isAllApis = activeApi === ALL_APIS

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
        actions={
          <>
            <ToolbarButton
              classes={classes}
              iconOnly
              icon={environment.online ? Wifi : WifiOff}
              variant={environment.online ? "default" : "warning"}
              pressed={!environment.online}
              title={
                environment.online
                  ? "Simulate going offline"
                  : "Go back online; queries with refetchOnReconnect will refetch"
              }
              onClick={() => setOnline(registry, !environment.online)}
            >
              {environment.online ? "Online" : "Offline"}
            </ToolbarButton>
            <ToolbarButton
              classes={classes}
              iconOnly
              icon={environment.focused ? Eye : EyeOff}
              variant={environment.focused ? "default" : "warning"}
              pressed={!environment.focused}
              title={
                environment.focused
                  ? "Simulate the tab losing focus"
                  : "Refocus; queries with refetchOnFocus will refetch"
              }
              onClick={() => setFocused(registry, !environment.focused)}
            >
              {environment.focused ? "Focused" : "Unfocused"}
            </ToolbarButton>
            <ToolbarButton
              classes={classes}
              iconOnly
              icon={RotateCcw}
              variant="danger"
              title={
                isAllApis
                  ? "Dispatches resetApiState for every registered api: clears every cached query/mutation result, error, and subscriber, and cancels in-flight requests."
                  : "Dispatches resetApiState: clears every cached query/mutation result, error, and subscriber for this api slice, and cancels in-flight requests. Equivalent to calling api.util.resetApiState()."
              }
              onClick={() => {
                const confirmMessage = isAllApis
                  ? "Reset all APIs? This clears every cached query and mutation across every registered api."
                  : "Reset API state? This clears every cached query and mutation."
                if (window.confirm(confirmMessage)) {
                  reporter.run("Reset", () => {
                    if (isAllApis) {
                      for (const path of reducerPaths)
                        resetApiState(registry, path)
                    } else {
                      resetApiState(registry, activeApi)
                    }
                  })
                }
              }}
            >
              {isAllApis ? "Reset All APIs" : "Reset API"}
            </ToolbarButton>
          </>
        }
      />

      <ApiHealthPanel classes={classes} healths={apiHealth} />

      <div className="rtkq:flex rtkq:flex-1 rtkq:min-h-0">
        <div
          ref={parentRef}
          className="rtkq:flex-1 rtkq:min-w-0 rtkq:overflow-y-auto"
        >
          {sorted.length === 0 ? (
            <EmptyState
              classes={classes}
              title="No queries yet"
              subtitle="Cached queries will appear here once your app dispatches them."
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
                    key={entry.queryCacheKey}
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
                    <QueryRow
                      classes={classes}
                      entry={entry}
                      simulated={
                        registry.getSimulation(
                          entry.reducerPath,
                          entry.queryCacheKey
                        )?.kind
                      }
                      showApi={isAllApis}
                      selected={isSelected}
                      onSelect={() =>
                        onSelectKey(
                          isSelected ? undefined : entry.queryCacheKey
                        )
                      }
                    />
                    {isSelected && (
                      <QueryDetail
                        classes={classes}
                        registry={registry}
                        entry={entry}
                        events={eventsForSelected}
                        onSelectTag={onSelectTag}
                        onRemoved={() => onSelectKey(undefined)}
                        initialSearch={
                          searchScope !== "key" && searchMode === "fuzzy"
                            ? search
                            : undefined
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
    </div>
  )
}

function QueryRow({
  classes,
  entry,
  simulated,
  showApi,
  selected,
  onSelect,
}: {
  classes: RtkQueryDevtoolsClasses
  entry: QueryEntry
  simulated: SimulationKind | undefined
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
        <StatusBadge status={entry.derivedStatus} classes={classes} />
      }
      apiLabel={showApi ? entry.reducerPath : undefined}
      title={entry.endpointName}
      subtitle={formatQueryCacheKey(entry.queryCacheKey, entry.originalArgs)}
      indicators={
        (entry.isPolling || simulated) && (
          <span className="rtkq:inline-flex rtkq:gap-1">
            {simulated && <SimulatedPill classes={classes} kind={simulated} />}
            {entry.isPolling && <PollingPill classes={classes} />}
          </span>
        )
      }
      badges={
        <span
          className={clsx(
            "rtkq:min-w-12 rtkq:shrink-0 rtkq:text-right rtkq:text-[10px] rtkq:whitespace-nowrap rtkq:tabular-nums",
            classes.textMuted
          )}
        >
          {entry.subscriberCount} subs
        </span>
      }
      timestamp={formatTimestamp(entry.fulfilledTimeStamp)}
      duration={formatDuration(durationMs)}
    />
  )
}

function QueryDetail({
  classes,
  registry,
  entry,
  events,
  onSelectTag,
  onRemoved,
  initialSearch,
}: {
  classes: RtkQueryDevtoolsClasses
  registry: DevtoolsRegistry
  entry: QueryEntry
  events: TimelineEvent[]
  onSelectTag: (tag: TagDescription) => void
  onRemoved: () => void
  initialSearch?: string
}) {
  const reporter = useActionReporter()
  const canRefetch = !!registry.getApi(entry.reducerPath)
  const simulation = registry.getSimulation(
    entry.reducerPath,
    entry.queryCacheKey
  )
  const needsApi =
    "Pass `apis: [api]` to createRtkQueryDevtools() to enable this"
  const simulateTitle = (what: string) =>
    !canRefetch
      ? needsApi
      : entry.status === "pending" || !entry.requestId
        ? "Wait for the request in flight to settle"
        : `Show this query ${what} until you restore it. Restoring refetches.`
  const canSimulate =
    canRefetch && entry.status !== "pending" && !!entry.requestId
  const trigger = (kind: SimulationKind) =>
    reporter.run("Simulation", () => {
      const result = simulate(registry, entry, kind)
      if (!result.ok) throw new Error(SIMULATION_REFUSED[result.reason])
    })
  return (
    <EntryDetail
      classes={classes}
      searchKey={entry.queryCacheKey}
      initialSearch={initialSearch}
      metaRows={[
        { label: "Endpoint", value: entry.endpointName },
        { label: "Type", value: entry.type },
        {
          label: "Cache key",
          value: (
            <span className="rtkq:font-mono rtkq:break-all">
              {formatQueryCacheKey(entry.queryCacheKey, entry.originalArgs)}
            </span>
          ),
        },
        {
          label: "Subscribers",
          value: `${entry.subscriberCount} (may lag up to 500ms)`,
        },
        {
          label: "Started",
          value: entry.startedTimeStamp
            ? new Date(entry.startedTimeStamp).toLocaleTimeString()
            : "—",
        },
        {
          label: "Fulfilled",
          value: entry.fulfilledTimeStamp
            ? `${new Date(entry.fulfilledTimeStamp).toLocaleTimeString()} (${formatRelativeTime(entry.fulfilledTimeStamp)})`
            : "—",
        },
        {
          label: "Duration",
          value:
            entry.startedTimeStamp !== undefined &&
            entry.fulfilledTimeStamp !== undefined
              ? formatDuration(
                  entry.fulfilledTimeStamp - entry.startedTimeStamp
                )
              : "—",
        },
      ]}
      tags={entry.providedTags}
      onTagClick={onSelectTag}
      extra={<EntryEvents events={events} classes={classes} />}
      jsonSections={[
        { label: "Arguments", value: entry.originalArgs },
        { label: "Data", value: entry.data },
        ...(entry.error !== undefined
          ? [{ label: "Error", value: entry.error }]
          : []),
        // The whole derived entry, mirroring TanStack's "Query Explorer". The
        // meta rows above are a curated view, and this is the escape hatch for
        // anything they leave out (raw `status`, `requestId`, tag shapes).
        { label: "Query entry", value: entry },
      ]}
      actions={
        <>
          <ToolbarButton
            classes={classes}
            icon={RefreshCw}
            disabled={!canRefetch}
            title={canRefetch ? undefined : needsApi}
            onClick={() =>
              reporter.reportRequest(
                `Refetch of ${entry.endpointName}`,
                reporter.run("Refetch", () =>
                  refetch(
                    registry,
                    entry.reducerPath,
                    entry.endpointName,
                    entry.originalArgs
                  )
                )
              )
            }
          >
            Refetch
          </ToolbarButton>
          {simulation ? (
            <ToolbarButton
              classes={classes}
              icon={RotateCcw}
              variant="warning"
              pressed
              title={`Ends the simulated ${simulation.kind === "error" ? "error" : "loading state"} and refetches`}
              onClick={() =>
                reporter.reportRequest(
                  `Restoring ${entry.endpointName}`,
                  reporter.run("Restore", () =>
                    restoreSimulation(registry, entry)
                  )
                )
              }
            >
              Restore
            </ToolbarButton>
          ) : (
            <>
              <ToolbarButton
                classes={classes}
                iconOnly
                icon={Loader2}
                variant="warning"
                disabled={!canSimulate}
                title={simulateTitle("loading")}
                onClick={() => trigger("loading")}
              >
                Simulate loading
              </ToolbarButton>
              <ToolbarButton
                classes={classes}
                iconOnly
                icon={CircleAlert}
                variant="warning"
                disabled={!canSimulate}
                title={simulateTitle("as failed")}
                onClick={() => trigger("error")}
              >
                Simulate error
              </ToolbarButton>
            </>
          )}
          {entry.providedTags.length > 0 && (
            <ToolbarButton
              classes={classes}
              icon={RotateCw}
              variant="warning"
              onClick={() =>
                reporter.run("Invalidate", () =>
                  invalidateTags(
                    registry,
                    entry.reducerPath,
                    entry.providedTags
                  )
                )
              }
            >
              Invalidate
            </ToolbarButton>
          )}
          <ToolbarButton
            classes={classes}
            icon={Trash2}
            variant="danger"
            onClick={() => {
              reporter.run("Remove", () =>
                removeQueryEntry(
                  registry,
                  entry.reducerPath,
                  entry.queryCacheKey
                )
              )
              onRemoved()
            }}
          >
            Remove
          </ToolbarButton>
        </>
      }
    />
  )
}
