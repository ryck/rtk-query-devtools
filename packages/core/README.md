<!-- Absolute URL: npm rewrites relative image paths, and `files` only ships dist. -->
<img src="https://rtk-query-devtools.ryck.dev/logo-lockup.png" alt="rtk-query-devtools" width="380">

A [TanStack DevTools](https://tanstack.com/devtools) plugin for RTK Query. Inspect cache
entries, mutations, tags, and requests in real time.

**[rtk-query-devtools.ryck.dev](https://rtk-query-devtools.ryck.dev/)** hosts a live demo, with the
panel running against a real RTK Query cache alongside TanStack Query's for comparison.

It brings TanStack Query's devtools experience to RTK Query: status at a glance, a
tag/invalidation explorer, a request timeline, and cache actions you can trigger from the
panel. The Redux DevTools extension's own [RTK Query monitor](https://github.com/reduxjs/redux-devtools/tree/main/packages/redux-devtools-rtk-query-monitor) inspects the cache; this
also lets you act on it. See [how they compare](#compared-with-the-redux-devtools-rtk-query-monitor).

## Install

```bash
pnpm add -D rtk-query-devtools @tanstack/react-devtools
```

`@reduxjs/toolkit`, `react`, and `react-dom` are peer dependencies you already have.

## Usage

Two steps. Add the middleware to your store:

```ts
import { configureStore } from "@reduxjs/toolkit"
import { createRtkQueryDevtools } from "rtk-query-devtools"
import { api } from "./api"

// `apis` is optional. Without it everything still works except Refetch,
// which needs the real api object to dispatch a thunk.
export const rtkqDevtools = createRtkQueryDevtools({ apis: [api] })

export const store = configureStore({
  reducer: { [api.reducerPath]: api.reducer },
  middleware: (getDefaultMiddleware) =>
    getDefaultMiddleware().concat(api.middleware, rtkqDevtools.middleware),
})
```

Then register the plugin:

```tsx
import { TanStackDevtools } from "@tanstack/react-devtools"
import { createRtkQueryDevtoolsPlugin } from "rtk-query-devtools"

export function App() {
  return (
    <>
      <YourApp />
      <TanStackDevtools plugins={[createRtkQueryDevtoolsPlugin()]} />
    </>
  )
}
```

No stylesheet import: the panel carries its own styles and injects them when it
first renders.

Multiple APIs are discovered automatically. An API selector appears in each tab once more
than one is found.

## What's in the panel

**Queries.** Every cache entry with a derived status (`fresh`, `fetching`, `error`,
`inactive`, `uninitialized`), subscriber count, polling indicator, and relative last-updated
time. Selecting one shows its args, data, error, provided tags, full request history, and the
raw entry. Actions: **Refetch**, **Invalidate tags**, **Remove**, plus a global **Reset API
state**. **Simulate error** and **Simulate loading** force an entry into either state, through
the same actions a real request dispatches, until you **Restore** it. A refetch that fails
says so in a notice, with the server's error.

The toolbar also carries **offline** and **focus** toggles that dispatch RTK Query's own
global actions, so you can exercise `refetchOnReconnect` and `refetchOnFocus` without
touching your app or your network.

**Mutations.** Keyed by request id (or `fixedCacheKey`), with arguments recovered from the
timeline, since RTK Query's mutation state doesn't retain them.

**Tags.** Provided tags grouped by type, each listing exactly the cache entries invalidating
it would hit (through RTK's own `selectInvalidatedBy` when the api is registered), with
per-tag **Invalidate**.

**Timeline.** A live request log with durations and outcomes, pause/clear, plus per-endpoint
timing aggregates (fastest / median / average / slowest) and error counts. Open a request to
**Replay** it, jump to its cache entry, or copy it as JSON.

An **API config** strip surfaces `keepUnusedDataFor`, `invalidationBehavior`, and the
`refetchOn*` flags, and warns when RTK Query reports `middlewareRegistered: "conflict"`,
which means the same api's middleware is registered twice and caching will misbehave.

## Compared with the Redux DevTools RTK Query monitor

The Redux DevTools extension ships an [RTK Query monitor](https://github.com/reduxjs/redux-devtools/tree/main/packages/redux-devtools-rtk-query-monitor) of its own, and it's good:
a sortable, filterable list of queries and mutations, with tabs for each entry's data, tags,
subscriptions, related actions and api state. If you already live in the extension, it may
be all you need.

This panel is built for a different job: acting on the cache while you debug, from inside the
page.

|                                                     | Redux DevTools RTK Query monitor                | rtk-query-devtools                     |
| --------------------------------------------------- | ----------------------------------------------- | -------------------------------------- |
| Runs in                                             | The Redux DevTools extension, or a dock monitor | The page, through TanStack DevTools    |
| List, sort, filter, regex search                    | ✓                                               | ✓                                      |
| Data, tags and subscribers per entry                | ✓                                               | ✓                                      |
| Redux actions related to an entry                   | ✓                                               | Request history                        |
| Api state and stats                                 | ✓                                               | Api config strip, per-endpoint timings |
| Refetch, invalidate, remove, reset                  |                                                 | ✓                                      |
| Simulate an error or loading state                  |                                                 | ✓                                      |
| Offline and focus simulation                        |                                                 | ✓                                      |
| Request timeline                                    |                                                 | ✓                                      |
| Tags grouped by type, with what they'd invalidate   |                                                 | ✓                                      |
| Search inside cached data                           |                                                 | ✓                                      |
| `inactive` status for entries about to be collected |                                                 | ✓                                      |

The two don't conflict: both read the same store, so you can run them side by side.

## Notes

- **Production builds tree-shake it out.** Both the middleware and the plugin become no-ops
  when `process.env.NODE_ENV === "production"`, so leaving them in your store config and app
  is safe. Deliberately want the real thing in a production build anyway (a hosted demo,
  say)? Import `createRtkQueryDevtools`/`createRtkQueryDevtoolsPlugin` from
  `rtk-query-devtools/production` instead, which skips the gate.
- **Subscriber counts lag by up to ~500ms.** RTK Query syncs subscription state into the
  store on a throttled timer, by design.
- **RTK Query has no "stale" concept** the way TanStack Query does; it evicts via
  `keepUnusedDataFor` instead, so there's deliberately no stale badge. An entry that's
  fulfilled with zero subscribers shows as `inactive`.

## Compatibility

|                            |                           |
| -------------------------- | ------------------------- |
| `@reduxjs/toolkit`         | `>=2.0.0`                 |
| `react` / `react-dom`      | `^18` or `^19`            |
| `@tanstack/react-devtools` | `>=0.9.0` (optional peer) |
| Node                       | `>=20`                    |

## License

MIT
