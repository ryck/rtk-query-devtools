---
"rtk-query-devtools": minor
---

Simulate errors and loading states, hear about failed actions, act on timeline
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
