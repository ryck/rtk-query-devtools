import { useVirtualizer } from "@tanstack/react-virtual"
import { ArrowUpRight, Copy, Pause, Play, RotateCw, Trash2 } from "lucide-react"
import { useRef, useState } from "react"
import { refetch } from "../../actions"
import type { DevtoolsRegistry } from "../../registry"
import { getRtkQuerySlice } from "../../selectors"
import type { EndpointType, TimelineEvent } from "../../types"
import { ALL_APIS, buildApiOptions } from "../all-apis"
import { formatDuration, formatTimestamp, safeStringify } from "../format"
import {
  enumCodec,
  sortOrderCodec,
  usePersistentState,
} from "../hooks/use-persistent-state"
import { createSearchMatcher, SEARCH_MODES, type SearchMode } from "../search"
import { useActionReporter } from "../notices"
import { computeTimelineStats } from "../stats"
import type { RtkQueryDevtoolsClasses } from "../theme"
import { EmptyState } from "./empty-state"
import { EntryDetail } from "./entry-detail"
import { EntryRow } from "./entry-row"
import { OutcomeBadge } from "./outcome-badge"
import { TimelineStatsPanel } from "./timeline-stats"
import type { SelectOption, SortOrder } from "./toolbar"
import { Toolbar, ToolbarButton } from "./toolbar"

const KIND_LABEL: Record<EndpointType, string> = {
  query: "query",
  mutation: "mutation",
  infinitequery: "infinite query",
}

export interface TimelineTabProps {
  classes: RtkQueryDevtoolsClasses
  registry: DevtoolsRegistry
  reducerPaths: string[]
  activeApi: string
  onApiChange: (reducerPath: string) => void
  onNavigateToQuery: (queryCacheKey: string, reducerPath: string) => void
}

export function TimelineTab({
  classes,
  registry,
  reducerPaths,
  activeApi,
  onApiChange,
  onNavigateToQuery,
}: TimelineTabProps) {
  const reporter = useActionReporter()
  const [search, setSearch] = usePersistentState("timeline.search", "")
  // The timeline is recorded oldest-first, so descending is newest-first, the
  // sensible default for a live event log.
  const [sortOrder, setSortOrder] = usePersistentState<SortOrder>(
    "timeline.sortOrder",
    -1,
    sortOrderCodec
  )
  const [searchMode, setSearchMode] = usePersistentState<SearchMode>(
    "timeline.searchMode",
    "fuzzy",
    enumCodec(SEARCH_MODES)
  )
  const [selectedId, setSelectedId] = useState<string | undefined>(undefined)

  // The registry's `version` bump is what re-renders this component (via the
  // panel root's useSyncExternalStore). `getTimeline()` always returns a
  // fresh copy, so there's nothing worth memoizing here; every render already
  // means the timeline may have changed.
  const isAllApis = activeApi === ALL_APIS
  const allEvents = isAllApis
    ? registry.getTimeline()
    : registry.getTimeline().filter((e) => e.reducerPath === activeApi)
  // Deliberately computed over *all* events for the api rather than the
  // filtered list: the summary describes the api, and would otherwise shift
  // under you as you type in the search box.
  const stats = computeTimelineStats(allEvents)
  const matcher = createSearchMatcher(search, searchMode)
  const filtered = allEvents.filter((e) => matcher.matches(e.endpointName))
  const sorted = sortOrder === -1 ? filtered.toReversed() : filtered
  const selected = sorted.find((e) => e.id === selectedId)
  const paused = registry.isTimelinePaused()

  const parentRef = useRef<HTMLDivElement>(null)
  const virtualizer = useVirtualizer({
    count: sorted.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => 44,
    // Rows are measured, not fixed: the selected one carries its detail.
    getItemKey: (index) => sorted[index]?.id ?? index,
    overscan: 10,
  })

  const apiOptions: SelectOption[] = buildApiOptions(reducerPaths)

  const detail = selected && (
    <EntryDetail
      classes={classes}
      actions={
        <TimelineActions
          classes={classes}
          registry={registry}
          event={selected}
          reporter={reporter}
          onNavigateToQuery={onNavigateToQuery}
        />
      }
      metaRows={[
        { label: "Kind", value: KIND_LABEL[selected.kind] },
        { label: "Request ID", value: selected.requestId },
        {
          label: "Started",
          value: formatTimestamp(selected.startedTimeStamp),
        },
        {
          label: "Settled",
          value: formatTimestamp(selected.settledTimeStamp),
        },
        {
          label: "Duration",
          value: formatDuration(selected.durationMs),
        },
        {
          label: "forceRefetch",
          value: String(!!selected.forceRefetch),
        },
        {
          label: "subscribe",
          value: String(selected.subscribe !== false),
        },
      ]}
      jsonSections={[
        { label: "Arguments", value: selected.originalArgs },
        ...(selected.error !== undefined
          ? [{ label: "Error", value: selected.error }]
          : []),
      ]}
    />
  )

  return (
    <div className="rtkq:flex rtkq:h-full rtkq:flex-col">
      <Toolbar
        classes={classes}
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search endpoint…"
        apiOptions={apiOptions}
        activeApi={activeApi}
        onApiChange={onApiChange}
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
              icon={paused ? Play : Pause}
              title={
                paused
                  ? "Resume capturing requests"
                  : "Pause capturing requests"
              }
              onClick={() => registry.setTimelinePaused(!paused)}
            >
              {paused ? "Resume" : "Pause"}
            </ToolbarButton>
            <ToolbarButton
              classes={classes}
              iconOnly
              icon={Trash2}
              variant="danger"
              title="Clear the timeline"
              onClick={() => registry.clearTimeline()}
            >
              Clear
            </ToolbarButton>
          </>
        }
      />

      <TimelineStatsPanel classes={classes} stats={stats} />

      <div className="rtkq:flex rtkq:flex-1 rtkq:min-h-0">
        <div
          ref={parentRef}
          className="rtkq:flex-1 rtkq:min-w-0 rtkq:overflow-y-auto"
        >
          {sorted.length === 0 ? (
            <EmptyState
              classes={classes}
              title="No requests captured yet"
              subtitle={
                paused
                  ? "Capture is paused."
                  : "Query and mutation lifecycles will appear here."
              }
            />
          ) : (
            <div
              style={{
                height: virtualizer.getTotalSize(),
                position: "relative",
              }}
            >
              {virtualizer.getVirtualItems().map((row) => {
                const event = sorted[row.index]
                if (!event) return null
                const isSelected = event === selected
                return (
                  <div
                    key={event.id}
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
                    <TimelineRow
                      classes={classes}
                      event={event}
                      showApi={isAllApis}
                      selected={isSelected}
                      onSelect={() =>
                        setSelectedId(isSelected ? undefined : event.id)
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

function TimelineRow({
  classes,
  event,
  showApi,
  selected,
  onSelect,
}: {
  classes: RtkQueryDevtoolsClasses
  event: TimelineEvent
  showApi: boolean
  selected: boolean
  onSelect: () => void
}) {
  return (
    <EntryRow
      classes={classes}
      selected={selected}
      expanded={selected}
      onSelect={onSelect}
      statusNode={<OutcomeBadge outcome={event.outcome} classes={classes} />}
      apiLabel={showApi ? event.reducerPath : undefined}
      title={event.endpointName}
      subtitle={KIND_LABEL[event.kind]}
      timestamp={formatTimestamp(event.startedTimeStamp)}
      duration={formatDuration(event.durationMs)}
    />
  )
}

function TimelineActions({
  classes,
  registry,
  event,
  reporter,
  onNavigateToQuery,
}: {
  classes: RtkQueryDevtoolsClasses
  registry: DevtoolsRegistry
  event: TimelineEvent
  reporter: ReturnType<typeof useActionReporter>
  onNavigateToQuery: (queryCacheKey: string, reducerPath: string) => void
}) {
  const isMutation = event.kind === "mutation"
  const canReplay = !isMutation && !!registry.getApi(event.reducerPath)
  // The entry this request filled may have been removed or collected since.
  const inCache =
    event.queryCacheKey !== undefined &&
    event.queryCacheKey in
      (getRtkQuerySlice(registry.getState(), event.reducerPath)?.queries ?? {})

  return (
    <>
      <ToolbarButton
        classes={classes}
        icon={RotateCw}
        disabled={!canReplay}
        title={
          isMutation
            ? "Replaying a mutation would send it to the server again, so it isn't offered"
            : canReplay
              ? "Runs this request again with the same arguments"
              : "Pass `apis: [api]` to createRtkQueryDevtools() to enable Replay"
        }
        onClick={() =>
          reporter.reportRequest(
            `Replay of ${event.endpointName}`,
            reporter.run("Replay", () =>
              refetch(
                registry,
                event.reducerPath,
                event.endpointName,
                event.originalArgs
              )
            )
          )
        }
      >
        Replay
      </ToolbarButton>
      {!isMutation && (
        <ToolbarButton
          classes={classes}
          icon={ArrowUpRight}
          disabled={!inCache}
          title={
            inCache
              ? "Opens the cache entry this request filled"
              : "This request's cache entry is no longer in the cache"
          }
          onClick={() => {
            if (event.queryCacheKey) {
              onNavigateToQuery(event.queryCacheKey, event.reducerPath)
            }
          }}
        >
          Query
        </ToolbarButton>
      )}
      <ToolbarButton
        classes={classes}
        iconOnly
        icon={Copy}
        title="Copy this request as JSON"
        onClick={() => {
          // Absent outside secure contexts, so this is a real branch.
          const clipboard = navigator.clipboard
          if (!clipboard) {
            reporter.notify({
              tone: "error",
              title: "Copy failed",
              detail: "The clipboard isn't available on this page.",
            })
            return
          }
          clipboard.writeText(safeStringify(event)).then(
            () => reporter.notify({ tone: "success", title: "Copied" }),
            (error: unknown) =>
              reporter.notify({
                tone: "error",
                title: "Copy failed",
                detail: String(error),
              })
          )
        }}
      >
        Copy
      </ToolbarButton>
    </>
  )
}
