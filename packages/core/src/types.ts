export type QueryStatus = "uninitialized" | "pending" | "fulfilled" | "rejected"

export type DerivedQueryStatus =
  | "uninitialized"
  | "fetching"
  | "error"
  | "fresh"
  | "inactive"

export type EndpointType = "query" | "mutation" | "infinitequery"

export interface TagDescription {
  type: string
  id?: string | number
}

export interface QueryEntry {
  reducerPath: string
  queryCacheKey: string
  endpointName: string
  type: "query" | "infinitequery"
  status: QueryStatus
  derivedStatus: DerivedQueryStatus
  originalArgs: unknown
  data: unknown
  error: unknown
  requestId: string | undefined
  startedTimeStamp: number | undefined
  fulfilledTimeStamp: number | undefined
  subscriberCount: number
  isPolling: boolean
  providedTags: TagDescription[]
}

export interface MutationEntry {
  reducerPath: string
  /** The key this entry is stored under in `mutations`: either `requestId` or a user-supplied `fixedCacheKey`. */
  cacheKey: string
  requestId: string
  endpointName: string
  status: QueryStatus
  data: unknown
  error: unknown
  startedTimeStamp: number | undefined
  fulfilledTimeStamp: number | undefined
}

export interface TagGroupEntry {
  id: string
  queryCacheKeys: string[]
}

export interface TagGroup {
  tagType: string
  entries: TagGroupEntry[]
}

export type TimelineOutcome = "pending" | "fulfilled" | "rejected" | "skipped"

export interface TimelineEvent {
  id: string
  reducerPath: string
  requestId: string
  /**
   * The cache entry this request targeted. Always set for queries and infinite
   * queries; `undefined` for mutations, which RTK keys by `requestId` rather
   * than by a cache key. Lets an entry's full request history be recovered,
   * since each refetch of the same entry gets a fresh `requestId`.
   */
  queryCacheKey: string | undefined
  kind: "query" | "mutation" | "infinitequery"
  endpointName: string
  originalArgs: unknown
  outcome: TimelineOutcome
  startedTimeStamp: number
  settledTimeStamp: number | undefined
  durationMs: number | undefined
  forceRefetch: boolean | undefined
  subscribe: boolean | undefined
  error: unknown
}

/**
 * The minimal surface of an RTK Query `api` object this package relies on.
 * Deliberately narrow: `endpoints[name].initiate` is the only thing we
 * actually call to change the cache (for Refetch; see actions.ts). Every other
 * cache-mutating action (reset/remove/invalidate) is constructible from
 * `reducerPath` alone as a plain action object, which sidesteps the
 * version-specific generic types `api.util.*` methods carry on a real
 * `Api<...>` instance (tag-type unions, readonly-vs-mutable arrays).
 *
 * The one `util` member is a read: `selectInvalidatedBy`, so the Tags tab
 * shows exactly what RTK itself would invalidate. It's optional, and typed
 * with the same `any` escape valve as `initiate`, for the same reason.
 */
export interface RtkQueryApiLike {
  reducerPath: string
  endpoints: Record<
    string,
    {
      // `arg`'s real type is per-endpoint (e.g. `number` for `getPost`, an
      // object for others), and `unknown` is too wide to be assignable *from*
      // a real, narrower `initiate`, per function parameter contravariance.
      // `any` is the correct, deliberate escape valve for this kind of
      // structural "the exact generic instantiation doesn't matter" typing.
      initiate?: (arg: any, options?: Record<string, unknown>) => unknown
    }
  >
  util?: {
    selectInvalidatedBy?: (
      state: any,
      tags: any
    ) => ReadonlyArray<{ queryCacheKey: string }>
  }
}

/** How a request the panel started ended. */
export type RequestOutcome = { ok: true } | { ok: false; error: unknown }

export type RefetchResult =
  | {
      ok: true
      /** Settles when the request does. Never rejects. */
      settled: Promise<RequestOutcome>
    }
  | { ok: false; reason: "api-not-registered" }

/** A state forced onto a query from the panel, until it's restored. */
export type SimulationKind = "error" | "loading"

export type SimulationResult =
  | { ok: true }
  | {
      ok: false
      reason:
        | "api-not-registered"
        | "not-settled"
        | "already-simulated"
        | "not-found"
    }

export interface RtkQueryDevtoolsOptions {
  /** RTK Query api instances to register for Refetch support. Optional. */
  apis?: RtkQueryApiLike[]
  /** Maximum number of timeline entries retained. Default: 500. */
  maxTimelineEntries?: number
}
