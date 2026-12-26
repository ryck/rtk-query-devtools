import type { SimulationKind } from "./types"

/**
 * Builds the RTK Query lifecycle actions the panel dispatches to force a query
 * into an error or loading state. They're the same `executeQuery` actions a
 * real request produces, so every reducer and middleware handler sees an
 * ordinary request, which is what makes the simulation faithful (a real error
 * also re-runs `providesTags`, restarts polling and so on).
 *
 * That's also the risk, and why this is its own module with tests against a
 * real store (simulation.test.ts): it relies on RTK internals the four plain
 * actions in actions.ts don't. Checked against RTK 2.17:
 *
 * - The `rejected` reducer only writes when `meta.requestId` matches the
 *   entry's current `requestId` and `meta.condition` is falsy.
 * - A `pending` action registers its `requestId` with the middleware: in the
 *   set of running requests that `invalidationBehavior: "delayed"` waits on,
 *   and with any `onQueryStarted` lifecycle. A simulated request must
 *   therefore always be *ended* (see `buildEndAction`), or invalidation would
 *   stall for the whole store.
 * - `meta.seq` must be a number: the invalidation handler takes
 *   `Math.max(lastSeq, meta.seq)`, and `undefined` would turn that into NaN.
 *   The entry's own `startedSeq` is a value the store has already seen, so it
 *   can't move anything forward.
 */

/** Marks the panel's own simulated actions, so the timeline skips them. */
export const SIMULATED_META_KEY = "rtkQueryDevtoolsSimulated"

/** The default value a simulated error carries, shaped like fetchBaseQuery's. */
export const SIMULATED_ERROR = {
  status: "CUSTOM_ERROR",
  error: "Simulated by rtk-query-devtools",
} as const

export interface Simulation {
  kind: SimulationKind
  reducerPath: string
  queryCacheKey: string
  endpointName: string
  originalArgs: unknown
  /**
   * The request the entry carries while simulated: its own for an error, a
   * made-up one for loading. When the entry's `requestId` moves on, a real
   * request has replaced the simulation.
   */
  requestId: string
  seq: number
}

export function isSimulatedAction(action: unknown): boolean {
  const meta = (action as { meta?: Record<string, unknown> } | null)?.meta
  return meta?.[SIMULATED_META_KEY] === true
}

function baseMeta(simulation: Simulation) {
  return {
    requestId: simulation.requestId,
    seq: simulation.seq,
    arg: {
      type: "query",
      endpointName: simulation.endpointName,
      originalArgs: simulation.originalArgs,
      queryCacheKey: simulation.queryCacheKey,
      subscribe: false,
      forceRefetch: true,
    },
    [SIMULATED_META_KEY]: true,
  }
}

/** Puts the entry into `rejected`, keeping its data, as a real error does. */
export function buildErrorAction(simulation: Simulation, error: unknown) {
  return {
    type: `${simulation.reducerPath}/executeQuery/rejected`,
    payload: error,
    error: { message: "Rejected" },
    meta: {
      ...baseMeta(simulation),
      rejectedWithValue: true,
      requestStatus: "rejected",
      aborted: false,
      condition: false,
    },
  }
}

/** Puts the entry into `pending` under a request that never completes. */
export function buildLoadingAction(simulation: Simulation) {
  return {
    type: `${simulation.reducerPath}/executeQuery/pending`,
    payload: undefined,
    meta: {
      ...baseMeta(simulation),
      requestStatus: "pending",
      startedTimeStamp: Date.now(),
    },
  }
}

/**
 * Ends a simulated loading request, so the middleware stops counting it as
 * running. It has to settle the entry too: RTK skips any new request for an
 * entry that's `pending`, so the refetch that restores it would otherwise
 * never start. Not `rejectedWithValue`, so the entry's provided tags stay as
 * they were; only a rejection *with a value* recomputes them.
 */
export function buildEndAction(simulation: Simulation) {
  return {
    type: `${simulation.reducerPath}/executeQuery/rejected`,
    payload: undefined,
    error: { message: "Simulation ended" },
    meta: {
      ...baseMeta(simulation),
      rejectedWithValue: false,
      requestStatus: "rejected",
      aborted: false,
      condition: false,
    },
  }
}
