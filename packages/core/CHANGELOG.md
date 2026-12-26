# rtk-query-devtools

## 0.7.0

### Minor Changes

- cc99875: Simulate errors and loading states, hear about failed actions, act on timeline
  requests, and see exactly what a tag invalidates.

  **Simulate error / Simulate loading.** Two buttons in a query's detail force it
  into `error` or hold it in `fetching`, as TanStack Query's devtools can. They
  dispatch the same `executeQuery` actions a real request does, so components and
  `providesTags` react exactly as they would to a real failure, and a flask marks
  the row while it's simulated. **Restore** ends the simulation and refetches. A
  simulated loading request is always ended, including when its entry is removed,
  so it can't hold up RTK's delayed invalidation. Like Refetch, both need the api
  passed in `apis`. The panel's own simulated actions don't appear in the
  timeline.

  **Notices.** A refetch, replay or restore that fails now says so in a notice
  in the panel's corner, with the server's error (`HTTP 503: …`), as does any
  panel action that throws. `refetch()`'s `RefetchResult` gains a `settled`
  promise reporting how the request ended.

  **Timeline actions.** An expanded request offers **Replay** (the same request
  again, for queries; mutations aren't replayed, as that would send them to the
  server again), **Query** (opens the cache entry it filled, switching api if
  needed) and **Copy** (the request as JSON).

  **Tags.** Each tag lists exactly the queries invalidating it would hit, through
  RTK's own `api.util.selectInvalidatedBy` when the api is registered and the same
  rules otherwise. That makes one surprise visible: a tag provided without an id
  invalidates every query of its type, not only the ones filed under it. The Tags
  tab is now virtualized like the others. `RtkQueryApiLike` gains an optional
  `util.selectInvalidatedBy`, which a real `api` already satisfies.

## 0.6.0

### Minor Changes

- dd46b04: Search by what an entry holds, not only by its key, and open details inline
  under their row.

  The Queries and Mutations search has a Key / Data / All scope toggle, matching
  TanStack Query devtools. Data searches a query's data and error, or a
  mutation's arguments, data and error, by key or value. It is a literal,
  case-insensitive substring in fuzzy mode (acronym matching over whole payloads
  matched nearly everything) and a per-value test in regex mode. The index is
  cached per object, and RTK Query's Immer-produced state keeps an object's
  identity until it changes, so typing never re-walks unchanged data.

  The detail now has its own search box, which filters the explorer to the
  matching paths, opens them, and highlights each match. Esc clears it. It
  starts from the list's search when that one is searching data.

  Details open beneath the selected row in Queries, Mutations and Timeline,
  instead of in a side panel; clicking the row again closes them. This removes
  the resizable side panel and its divider, and the close button that panel had.
  The full cache key moves into the query detail's meta rows, and the actions sit
  in its top-right corner.

  Smaller changes:

  - The Online, Focused and Reset buttons, and the Timeline's Pause and Clear,
    are icon-only, with the label kept as their tooltip and accessible name.
  - Invalidate buttons use the amber of the other state-changing controls.
  - The API and sort dropdowns use the panel's own chevron instead of the
    platform's arrow, and the Asc/Desc arrow moves after its label to match.
  - The list search no longer stretches across wide panels, and has an
    accessible name.
  - The timestamp column no longer wraps in 12-hour locales.
  - The polling indicator sits after the cache key, and the subscriber count is
    a fixed-width column, so neither pushes a row's columns out of line.

## 0.5.0

### Minor Changes

- 5d70fce: Add an "All APIs" option to every tab's api selector. It's the default when more than one api is registered, merging queries, mutations, tags, and timeline events from every api into one list with a slice-name pill on the right of each row, just before its subscriber count. "Reset API" becomes "Reset All APIs" and resets every registered api when this option is active. The queries tab's API config strip also collapses into a single top-level disclosure in this mode, with each api nested inside as its own independently-expandable row, instead of stacking one strip per api. Single-api apps are unaffected — the selector still only appears once there's more than one api to choose between.

## 0.4.0

### Minor Changes

- Add a `rtk-query-devtools/production` entry point that exports `createRtkQueryDevtools` and `createRtkQueryDevtoolsPlugin` without the `process.env.NODE_ENV === "production"` no-op gate the default entry applies. Use it when you deliberately want the real middleware and panel in a production build, e.g. a hosted demo — mirrors the same escape hatch `@tanstack/react-query-devtools/production` already provides.

## 0.3.2

### Patch Changes

- 72a51dc: Fix a stale-codec hazard in `usePersistentState`, and ship unbundled type declarations.

  `usePersistentState` assigned to a ref during render to keep an inline `codec`
  object from retriggering its write effect. Writing a ref mid-render is
  observable when React renders without committing — under a concurrent
  re-render the persisted value could be serialised with a codec from a render
  that was thrown away. The assignment now happens in an effect declared ahead
  of the write effect, so the codec is current by the time the write reads it.
  No API change, and the read-on-mount / write-on-change behaviour is unchanged.

  The package now builds under TypeScript 7. Two consequences for the published
  artifact:

  - `dist/` carries per-file `.d.ts` instead of a single bundled declaration.
    API Extractor, which `bundleTypes` relies on, cannot follow the declarations
    TS 7 emits (it fails on `Record` with "Unable to follow symbol"), and this
    is not fixed in its current release. `types` still points at
    `dist/index.d.ts` and the exported types are identical — there are simply
    more files in the tarball.
  - Building from source now needs `@typescript/typescript6` alongside
    TypeScript 7, because TS 7 no longer ships the JavaScript Compiler API the
    declaration emitter uses. This is a devDependency and does not affect
    consumers.

## 0.3.1

### Patch Changes

- 425f9c5: Row lists (Queries, Mutations, Timeline) are now single-line: the subtitle
  (cache key/args, request id, or kind) renders inline next to the endpoint
  name instead of wrapping to a second line, so rows no longer take up double
  the vertical space.

  Every row now also ends in the same two fixed-width columns, in the same
  position, across all three tabs: a wall-clock timestamp and a duration.
  Queries and Mutations previously showed no duration in the row (and Queries
  showed a relative "2s ago" instead); Timeline previously showed only a
  duration. All three now show `HH:MM:SS` + duration, aligned identically, so
  scanning down any panel reads as one consistent table instead of three
  different layouts.

  The detail panel (shown when a row is selected) is now resizable by dragging
  the divider between the row list and the panel, or via keyboard (arrow keys
  to nudge, Home/Enter to reset, double-click to reset). Its width persists
  across sessions and is shared across all three tabs, so resizing it once
  keeps it consistent everywhere. It also now has a close button in its
  header to deselect without needing to find the originating row again.

  Status/outcome badges (Queries' fetching/error/fresh/etc, Mutations'
  pending/fulfilled/etc, Timeline's pending/fulfilled/rejected/skipped, and
  the "polling" indicator) are now icon-only, colour-coded pills instead of
  icon+text — the full label is still available via a native tooltip
  (`title`) and screen-reader `aria-label`. This keeps rows narrower without
  losing the status information.

  Toolbar buttons (`ToolbarButton`) now always render with a neutral border
  and label colour — only their icon carries the semantic colour
  (accent/danger/warning/success), instead of both border and text changing
  per variant. This makes rows of buttons (e.g. Online/Focused/Reset API)
  read as one consistent group instead of a mix of differently-outlined
  pills. "Reset API state" is renamed to "Reset API" and now has an icon and
  an explanatory tooltip; "Remove" (Queries/Mutations) now has a trash icon
  too, so the danger colour isn't lost now that it only lives on the icon.

  The Tags tab's "Invalidate all"/"Invalidate" buttons now show a brief
  "Invalidated" confirmation (with a checkmark) after being clicked, since
  invalidating tags only marks matching queries stale — only ones with an
  active subscriber refetch immediately — which could otherwise look like
  the click did nothing.

  The Queries detail panel's "Refetch" and "Invalidate tags" (now just
  "Invalidate", matching the Tags tab's wording) buttons now have icons too,
  consistent with every other action button. Status/outcome badge tooltips
  are now capitalised (e.g. "Fresh" instead of "fresh") to match normal
  sentence casing elsewhere in the UI.

## 0.3.0

### Minor Changes

- acfbbfd: The panel now carries its own styles and injects them on first render.

  **Breaking:** the `rtk-query-devtools/style.css` export has been removed. Delete
  the import, which is no longer needed and will now fail to resolve:

  ```diff
    import { createRtkQueryDevtoolsPlugin } from "rtk-query-devtools";
  - import "rtk-query-devtools/style.css";
  ```

  A library build extracts CSS into a separate file and drops the import from the
  JS, which meant forgetting that one line produced an unstyled panel with no
  error explaining why. The stylesheet is now embedded in the panel module.

  Production bundles are unaffected in size. The panel is only reachable from the
  development branch of `createRtkQueryDevtoolsPlugin`, so a minified production
  build drops the panel and its embedded CSS together, exactly as before.

## 0.2.0

### Minor Changes

- 4266ca6: First release

### Patch Changes

- f15b362: Update homepage
- cac2537: Bump
