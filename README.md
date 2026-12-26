<div align="center">

<img src="apps/web/public/logo-lockup.png" alt="rtk-query-devtools" width="380">

**A [TanStack DevTools](https://tanstack.com/devtools) plugin for RTK Query.**<br>
Inspect cache entries, mutations, tags, and requests in real time.

[![npm](https://img.shields.io/npm/v/rtk-query-devtools?color=f2a93b&labelColor=0c0f16)](https://www.npmjs.com/package/rtk-query-devtools)
[![CI](https://img.shields.io/github/actions/workflow/status/ryck/rtk-query-devtools/ci.yml?branch=main&labelColor=0c0f16)](https://github.com/ryck/rtk-query-devtools/actions/workflows/ci.yml)
[![license](https://img.shields.io/npm/l/rtk-query-devtools?color=8a93a6&labelColor=0c0f16)](LICENSE)

[**Live playground**](https://rtk-query-devtools.ryck.dev/playground) ·
[**Features**](https://rtk-query-devtools.ryck.dev/features) ·
[**Package docs**](packages/core/README.md)

</div>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="apps/web/public/features/dark/queries-list.png">
  <img alt="The Queries tab, listing cache entries with their status, subscriber count and last-updated time" src="apps/web/public/features/light/queries-list.png">
</picture>

## Why

TanStack Query's devtools let you see every query and act on it: refetch, invalidate,
reset, simulate going offline. RTK Query's inspection lives in the Redux DevTools extension,
which has a capable [RTK Query monitor](https://github.com/reduxjs/redux-devtools/tree/main/packages/redux-devtools-rtk-query-monitor) but is read-only.

This brings the TanStack experience to RTK Query: derived status per cache entry, a tag and
invalidation explorer, a request timeline with per-endpoint timings, and cache actions you can
fire while you debug, all inside the TanStack DevTools shell your app may already use.

### Compared with the Redux DevTools RTK Query monitor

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

## Quick start

```bash
pnpm add -D rtk-query-devtools @tanstack/react-devtools
```

```ts
// store.ts
import { configureStore } from "@reduxjs/toolkit"
import { createRtkQueryDevtools } from "rtk-query-devtools"
import { api } from "./api"

export const rtkqDevtools = createRtkQueryDevtools({ apis: [api] })

export const store = configureStore({
  reducer: { [api.reducerPath]: api.reducer },
  middleware: (getDefaultMiddleware) =>
    getDefaultMiddleware().concat(api.middleware, rtkqDevtools.middleware),
})
```

```tsx
// App.tsx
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

No stylesheet import, and both pieces become no-ops in production builds, so they are safe to
leave in place. See **[packages/core/README.md](packages/core/README.md)** for the full API,
what each tab does, and compatibility.

## Repository

A pnpm workspace, orchestrated with [Turborepo](https://turbo.build/).

| Path                | What it is                                                                       |
| ------------------- | -------------------------------------------------------------------------------- |
| `packages/core`     | The published `rtk-query-devtools` package: middleware, selectors, and the panel |
| `packages/demo-api` | An in-memory fake backend, shared so both demos hit identical data and timing    |
| `apps/demo`         | Minimal Vite app the Playwright suite drives                                     |
| `apps/web`          | The marketing site and live playground at `rtk-query-devtools.ryck.dev`          |

`apps/web` runs the panel next to TanStack Query's own devtools against the same fake API,
which makes the two directly comparable.

## Development

Requires Node `>=24` and pnpm `>=11`. (The published package itself only needs Node `>=20`.)

```bash
pnpm install
pnpm dev:demo   # the demo app the e2e suite uses
pnpm dev:web    # the site and playground, on https://rtk-query-devtools.localhost
```

The dev URL comes from [portless](https://portless.sh). The first run asks for your password, to use port 443 and trust a local certificate. `PORTLESS=0 pnpm dev:web` skips it and uses Vite's own port.

`pnpm dev` runs `packages/core` in watch mode, for working on the panel with either app
running alongside it.

### Checks

```bash
pnpm lint        # oxlint
pnpm format      # oxfmt
pnpm typecheck   # builds dependencies first, then tsc
pnpm test        # unit tests (Vitest), watch mode
pnpm test:ci     # unit tests, single run
pnpm test:e2e    # Playwright, against apps/demo
```

> [!IMPORTANT]
> `pnpm test:e2e` runs against the **built** `packages/core`, so run `pnpm build` first (or
> `pnpm typecheck`, which builds as a side effect). Without it the demo resolves a stale
> `dist` and new panel behaviour looks like it is simply missing.

Unit tests deliberately run against a real store built with `configureStore` and `createApi`
rather than hand-written state fixtures, because the internal RTK Query action types this
package depends on are its main version-coupling risk, and only a real store catches a rename.

### Screenshots, clips and OG cards

The images and clips on `/features`, and the OG card of each page, are captured from the real
panel, never mocked up:

```bash
pnpm dev:demo                        # in one terminal, then in another:
pnpm --filter web run feature-shots  # stills, both themes
pnpm --filter web run feature-clips  # clips, both themes, and the OG card's extra clips
pnpm --filter web run build && pnpm --filter web run og-image  # the OG cards
```

They need ffmpeg on `PATH`. The OG cards use the clips, so record those first.

## Releasing

Handled by [changesets](https://github.com/changesets/changesets). Add one describing your
change:

```bash
pnpm changeset
```

Merging to `main` opens a release PR that applies the version bump and changelog. Merging
_that_ runs `scripts/publish.sh`, which publishes to npm through
[trusted publishing](https://docs.npmjs.com/trusted-publishers) (no token, with provenance),
waits for the registry to have it, and tags the release so the workflow creates the GitHub
release. Versions are never edited by hand.

## License

[MIT](LICENSE)
