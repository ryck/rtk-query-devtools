import type { DevtoolsRegistry } from "./registry"
import {
  buildEndAction,
  buildErrorAction,
  buildLoadingAction,
  SIMULATED_ERROR,
  type Simulation,
} from "./simulation"
import type {
  MutationEntry,
  QueryEntry,
  RefetchResult,
  RequestOutcome,
  SimulationKind,
  SimulationResult,
  TagDescription,
} from "./types"

/**
 * These four action types are constructible from `reducerPath` alone. They
 * are plain `createAction`/`createSlice` action creators in RTK Query with
 * no transformation of their payload, so dispatching the literal action
 * object is equivalent to calling `api.util.<name>(...)`. Only Refetch
 * requires the actual `api` object, because it dispatches a thunk.
 */

export function resetApiState(
  registry: DevtoolsRegistry,
  reducerPath: string
): void {
  registry.dispatch({ type: `${reducerPath}/resetApiState` })
}

export function removeQueryEntry(
  registry: DevtoolsRegistry,
  reducerPath: string,
  queryCacheKey: string
): void {
  registry.dispatch({
    type: `${reducerPath}/queries/removeQueryResult`,
    payload: { queryCacheKey },
  })
}

export function removeMutationEntry(
  registry: DevtoolsRegistry,
  reducerPath: string,
  entry: Pick<MutationEntry, "requestId" | "cacheKey">
): void {
  const fixedCacheKey =
    entry.cacheKey !== entry.requestId ? entry.cacheKey : undefined
  registry.dispatch({
    type: `${reducerPath}/mutations/removeMutationResult`,
    payload: { requestId: entry.requestId, fixedCacheKey },
  })
}

export function invalidateTags(
  registry: DevtoolsRegistry,
  reducerPath: string,
  tags: ReadonlyArray<TagDescription | string>
): void {
  registry.dispatch({ type: `${reducerPath}/invalidateTags`, payload: tags })
}

/**
 * Online/offline and focus are **global** RTK Query state rather than per-api:
 * these four action types carry no `reducerPath`, and every registered api's
 * config slice reduces them. That's why, unlike everything else in this file,
 * they take no `reducerPath` argument.
 *
 * They are not inert flags. RTK Query's middleware matches `__rtkq/online`
 * and `__rtkq/focused` to drive `refetchOnReconnect` and `refetchOnFocus`
 * refetches, so toggling these exercises the same code path a real
 * reconnect or tab-focus would.
 */
export function setOnline(registry: DevtoolsRegistry, online: boolean): void {
  registry.dispatch({ type: online ? "__rtkq/online" : "__rtkq/offline" })
}

/** See {@link setOnline}. Also global, and drives `refetchOnFocus`. */
export function setFocused(registry: DevtoolsRegistry, focused: boolean): void {
  registry.dispatch({ type: focused ? "__rtkq/focused" : "__rtkq/unfocused" })
}

/** Requires an `api` registered via `createRtkQueryDevtools({ apis: [...] })`. */
export function refetch(
  registry: DevtoolsRegistry,
  reducerPath: string,
  endpointName: string,
  originalArgs: unknown
): RefetchResult {
  const api = registry.getApi(reducerPath)
  const initiate = api?.endpoints[endpointName]?.initiate
  if (!api || !initiate) return { ok: false, reason: "api-not-registered" }

  const request = registry.dispatch(
    initiate(originalArgs, { subscribe: false, forceRefetch: true })
  ) as { unwrap?: () => Promise<unknown> } | undefined
  // `initiate` returns a promise-like with `unwrap()`, which rejects with the
  // request's error. Anything else (a test double, a custom middleware that
  // swallowed the thunk) has nothing to wait on.
  const settled: Promise<RequestOutcome> =
    typeof request?.unwrap === "function"
      ? request.unwrap().then(
          () => ({ ok: true }),
          (error: unknown) => ({ ok: false, error })
        )
      : Promise.resolve({ ok: true })
  return { ok: true, settled }
}

let simulatedRequestCount = 0

/**
 * Forces a query into an error or loading state, as TanStack Query's
 * devtools do, until {@link restoreSimulation}. The query must have settled
 * once: an error needs the request it failed, and an in-flight request
 * would overwrite either state the moment it lands.
 *
 * Needs the api registered, like Refetch, because restoring is a refetch:
 * a simulated state has no real data of its own to go back to.
 */
export function simulate(
  registry: DevtoolsRegistry,
  entry: QueryEntry,
  kind: SimulationKind,
  error: unknown = SIMULATED_ERROR
): SimulationResult {
  if (!registry.getApi(entry.reducerPath)?.endpoints[entry.endpointName]) {
    return { ok: false, reason: "api-not-registered" }
  }
  if (registry.getSimulation(entry.reducerPath, entry.queryCacheKey)) {
    return { ok: false, reason: "already-simulated" }
  }
  const raw = rawQueryEntry(registry, entry.reducerPath, entry.queryCacheKey)
  if (!raw) return { ok: false, reason: "not-found" }
  if (!raw.requestId || raw.status === "pending") {
    return { ok: false, reason: "not-settled" }
  }

  const simulation: Simulation = {
    kind,
    reducerPath: entry.reducerPath,
    queryCacheKey: entry.queryCacheKey,
    endpointName: entry.endpointName,
    originalArgs: entry.originalArgs,
    requestId:
      kind === "error"
        ? raw.requestId
        : `rtk-query-devtools-simulated-${++simulatedRequestCount}`,
    seq: raw.startedSeq ?? 0,
  }
  // Recorded first, so the middleware's reconcile pass on this very dispatch
  // already sees the entry's new requestId as the simulation's own.
  registry.setSimulation(simulation)
  registry.dispatch(
    kind === "error"
      ? buildErrorAction(simulation, error)
      : buildLoadingAction(simulation)
  )
  return { ok: true }
}

/**
 * Ends a simulation and refetches, which is the only honest way back: the
 * entry's real state is whatever the server says now. Returns the refetch's
 * result, so a failed restore can be reported.
 */
export function restoreSimulation(
  registry: DevtoolsRegistry,
  entry: QueryEntry
): RefetchResult {
  const simulation = registry.getSimulation(
    entry.reducerPath,
    entry.queryCacheKey
  )
  if (simulation) {
    registry.deleteSimulation(entry.reducerPath, entry.queryCacheKey)
    if (simulation.kind === "loading") {
      registry.dispatch(buildEndAction(simulation))
    }
  }
  return refetch(
    registry,
    entry.reducerPath,
    entry.endpointName,
    entry.originalArgs
  )
}

function rawQueryEntry(
  registry: DevtoolsRegistry,
  reducerPath: string,
  queryCacheKey: string
): { requestId?: string; status?: string; startedSeq?: number } | undefined {
  const state = registry.getState() as
    | Record<string, { queries?: Record<string, never> }>
    | undefined
  return state?.[reducerPath]?.queries?.[queryCacheKey]
}
