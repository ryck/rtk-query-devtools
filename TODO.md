# TODO

Parked work from the ReactQueryDevtoolsPanel parity effort. Phases 1–3 are done and
shipped; 4 and 5 are not started.

The gap analysis these phases came from was taken against the real, unminified source of
`@tanstack/query-devtools@5.101.4` (the tarball ships `src/`). Findings below were verified
against installed `@reduxjs/toolkit@2.12.0`. They cost real digging, so they're recorded
here rather than re-derived.

## Done

| Phase | What                                                                                                                                                                                                                                                                            |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1     | Explorer & inspection: per-node copy, 100-item chunking, `N items` hints, raw entry/mutation explorer sections, mutation Arguments via timeline correlation, adopted the previously-dead formatters. Also fixed two latent bugs: `Error` and `Date` both rendered as bare `{}`. |
| 2     | Toolbar & UX parity: Asc/Desc sort toggle (comparators rewritten ascending so the labels are truthful), sort selector for Mutations, `localStorage` persistence under `rtkq-devtools:`, fuzzy search via `@tanstack/match-sorter-utils`.                                        |
| 3     | Environment simulation: `setOnline`/`setFocused` global actions + amber toolbar toggles, backed by tests asserting real `refetchOnReconnect`/`refetchOnFocus` refetches.                                                                                                        |

A second benchmark, against `@redux-devtools/rtk-query-monitor` (the RTK-native inspector in
`reduxjs/redux-devtools`), is also complete:

| Phase | What                                                                                                                                                                                                                                              |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A     | **Bug fix.** `provided` changed shape in RTK 2.6.2; we read the new shape unconditionally, so the panel _crashed_ on RTK 2.0–2.6.1 despite a `>=2.0.0` peer range. Normalized behind a `WeakMap`, deriving the reverse index the old shape lacks. |
| B     | Per-entry request history: `TimelineEvent.queryCacheKey` plus a "Requests (n)" section in the query detail.                                                                                                                                       |
| C     | API health strip: the `config` slice nothing surfaces, plus an always-visible `middlewareRegistered: "conflict"` warning.                                                                                                                         |
| D     | Aggregate timings: per-endpoint fastest/median/average/slowest + error counts, slowest first.                                                                                                                                                     |
| E     | Polish: tab counts, regex search toggle, tab/panel a11y wiring.                                                                                                                                                                                   |

---

## Phase 4: Cache editing (parked)

The highest-value remaining work, and the deepest internals coupling in the package.

**This reverses a v1 decision.** `PLAN.md` records "**No cache editing**" as settled. That was
right for v1; revisit deliberately, not by accident.

- **`api.util` has what's needed:** `updateQueryData`, `upsertQueryData`, `patchQueryData`
  exist at runtime. `RtkQueryApiLike.util` (types.ts) already exists, with only
  `selectInvalidatedBy`; widen it the same way, every member optional at runtime, and disable
  the control with an explanatory tooltip when `apis` wasn't passed.
- **Editing** (`json-tree.tsx`, `entry-detail.tsx`): inline edit for string/number/boolean
  leaves and delete for collection members via `updateQueryData`; a bulk JSON editor toggled
  by a pencil icon (TanStack swaps its heading "Data Explorer" ↔ "Data Editor"), with
  `Cancel`/`Save` and an `Invalid Value` parse error. Gate to `type === "query"`, since infinite
  queries' `{pages, pageParams}` needs its own UX and is explicitly out of scope.
- Report failures through the notices (`useActionReporter` in `plugin/notices.tsx`), and test
  against a real store, as `simulation.test.ts` does.

**Done in 0.7.0**, from the old Phase 4: state simulation (`simulate` / `restoreSimulation` in
actions.ts, the RTK coupling documented in `simulation.ts`), and action failures surfaced as
notices. Two things differ from the original plan, both found by testing against a real
store:

- A simulated _loading_ request has to be **ended**, not just replaced by Restore's refetch:
  RTK skips new requests for a pending entry, and its middleware counts the fake request as
  running, which stalls `invalidationBehavior: "delayed"` for the whole store.
- Simulation needs `apis`, since Restore is a refetch.

Not done: TanStack's `errorTypes` option (`{ name, initializer }[]`, a dropdown of error
values to simulate). `simulate()` already takes the error value, so it's UI only.

---

## Phase 5: Deepen our differentiators (done in 0.7.0)

Timeline row actions (Replay, Query, Copy), exact tag → query resolution through
`selectInvalidatedBy` (`selectInvalidatedBy` in selectors.ts), and a virtualized Tags tab.

---

## Deliberately not doing

Recorded so these don't get re-litigated:

- **Per-query `Reset`.** No RTK Query equivalent. `resetQueries` restores a query to its
  initial state; RTKQ's nearest action is `removeQueryResult`, which is already our Remove.
- **A `stale` status.** RTK Query has no staleness model (only `keepUnusedDataFor` eviction).
  Inventing one would misrepresent the library.
- **Panel position, resize, theme preference, Picture-in-Picture.** Owned by the TanStack
  DevTools shell we render into, not by a plugin.
- **`static` badge.** No RTKQ concept.
- **Persisting the Tags tab search.** It's seeded by cross-tab navigation, and a restored
  value would silently override that.

## Gotcha

`pnpm test:e2e` runs against the **built** `packages/core`, so run `pnpm run build` (or
`pnpm run typecheck`, which builds first) before it; otherwise the demo silently resolves a
stale `dist` and new UI appears to be missing.
