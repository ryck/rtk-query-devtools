import { beforeEach, describe, expect, it, vi } from "vitest"
import {
  invalidateTags,
  refetch,
  removeQueryEntry,
  restoreSimulation,
  simulate,
} from "./actions"
import { createDevtoolsMiddleware } from "./middleware"
import { DevtoolsRegistry } from "./registry"
import { selectInvalidatedBy, selectQueryEntries } from "./selectors"
import { SIMULATED_ERROR } from "./simulation"
import {
  createTestApi,
  createTestStore,
  jsonResponse,
  type Post,
} from "./test-utils/test-api"
import type { QueryEntry } from "./types"

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn())
  vi.mocked(fetch).mockImplementation(async (input) => {
    const url = String(input instanceof Request ? input.url : input)
    if (url.endsWith("/posts")) {
      return jsonResponse([1, 2].map((id) => ({ id, title: `Post ${id}` })))
    }
    const id = Number(url.split("/").pop())
    return jsonResponse({ id, title: `Post ${id}` } satisfies Post)
  })
})

async function setup({ register = true } = {}) {
  const registry = new DevtoolsRegistry()
  const api = createTestApi()
  if (register) registry.configure({ apis: [api] })
  const store = createTestStore(api, [createDevtoolsMiddleware(registry)])
  const post1 = store.dispatch(api.endpoints.getPost.initiate(1))
  const post2 = store.dispatch(api.endpoints.getPost.initiate(2))
  await Promise.all([post1, post2])
  const entry = (id: number): QueryEntry => {
    const found = selectQueryEntries(store.getState(), api.reducerPath).find(
      (e) => e.originalArgs === id
    )
    if (!found) throw new Error(`no entry for getPost(${id})`)
    return found
  }
  return { registry, api, store, entry }
}

describe("simulate error", () => {
  it("rejects the entry with the simulated error, keeping its data", async () => {
    const { registry, entry } = await setup()
    const before = registry.getTimeline().length

    expect(simulate(registry, entry(1), "error")).toEqual({ ok: true })

    const after = entry(1)
    expect(after.status).toBe("rejected")
    expect(after.derivedStatus).toBe("error")
    expect(after.error).toEqual(SIMULATED_ERROR)
    expect(after.data).toEqual({ id: 1, title: "Post 1" })
    expect(
      registry.getSimulation(after.reducerPath, after.queryCacheKey)
    ).toMatchObject({ kind: "error" })
    // The panel's own action isn't a request the app made.
    expect(registry.getTimeline()).toHaveLength(before)
  })

  it("restores by refetching, and clears the simulation", async () => {
    const { registry, entry } = await setup()
    simulate(registry, entry(1), "error")
    vi.mocked(fetch).mockClear()

    const result = restoreSimulation(registry, entry(1))
    expect(result.ok).toBe(true)
    if (result.ok) expect(await result.settled).toEqual({ ok: true })

    expect(fetch).toHaveBeenCalledTimes(1)
    expect(entry(1).status).toBe("fulfilled")
    expect(entry(1).error).toBeUndefined()
    expect(
      registry.getSimulation(entry(1).reducerPath, entry(1).queryCacheKey)
    ).toBeUndefined()
  })
})

describe("simulate loading", () => {
  it("puts the entry into pending without fetching", async () => {
    const { registry, entry } = await setup()
    vi.mocked(fetch).mockClear()

    expect(simulate(registry, entry(1), "loading")).toEqual({ ok: true })

    expect(entry(1).status).toBe("pending")
    expect(entry(1).derivedStatus).toBe("fetching")
    expect(entry(1).data).toEqual({ id: 1, title: "Post 1" })
    expect(fetch).not.toHaveBeenCalled()
  })

  // RTK's default `invalidationBehavior: "delayed"` holds invalidations
  // until no request is running. A simulated request that never ended would
  // hold them for the whole store, forever.
  it("doesn't hold up invalidation once restored", async () => {
    const { registry, api, entry } = await setup()
    simulate(registry, entry(2), "loading")
    const restored = restoreSimulation(registry, entry(2))
    if (restored.ok) await restored.settled
    vi.mocked(fetch).mockClear()

    invalidateTags(registry, api.reducerPath, [{ type: "Post", id: 1 }])

    await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(1))
  })

  // RTK skips new requests for a pending entry, so nothing can replace a
  // simulated loading state but the entry going away.
  it("ends itself when its entry is removed", async () => {
    const { registry, api, entry } = await setup()
    const { queryCacheKey } = entry(2)
    simulate(registry, entry(2), "loading")

    removeQueryEntry(registry, api.reducerPath, queryCacheKey)
    expect(
      registry.getSimulation(api.reducerPath, queryCacheKey)
    ).toBeUndefined()
    vi.mocked(fetch).mockClear()

    invalidateTags(registry, api.reducerPath, [{ type: "Post", id: 1 }])

    await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(1))
  })
})

describe("simulate guards", () => {
  it("needs the api registered, since restoring is a refetch", async () => {
    const { registry, entry } = await setup({ register: false })
    expect(simulate(registry, entry(1), "error")).toEqual({
      ok: false,
      reason: "api-not-registered",
    })
  })

  it("won't stack a second simulation on the same entry", async () => {
    const { registry, entry } = await setup()
    simulate(registry, entry(1), "error")
    expect(simulate(registry, entry(1), "loading")).toEqual({
      ok: false,
      reason: "already-simulated",
    })
  })

  it("waits for a request in flight to settle", async () => {
    const { registry, api, store, entry } = await setup()
    void store.dispatch(
      api.endpoints.getPost.initiate(1, { forceRefetch: true })
    )
    expect(simulate(registry, entry(1), "error")).toEqual({
      ok: false,
      reason: "not-settled",
    })
  })
})

describe("refetch", () => {
  it("reports a request that failed", async () => {
    const { registry, api } = await setup()
    vi.mocked(fetch).mockResolvedValue(
      jsonResponse({ message: "nope" }, { status: 500 })
    )

    const result = refetch(registry, api.reducerPath, "getPost", 1)

    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(await result.settled).toEqual({
      ok: false,
      error: { status: 500, data: { message: "nope" } },
    })
  })
})

describe("selectInvalidatedBy", () => {
  it("matches RTK's own answer, with and without the api", async () => {
    const { api, store } = await setup()
    await store.dispatch(api.endpoints.listPosts.initiate())
    const state = store.getState()

    const cases = [
      [{ type: "Post", id: 1 }],
      [{ type: "Post", id: "LIST" }],
      // No id: every query providing the type, whatever its ids.
      [{ type: "Post" }],
      [{ type: "Missing" }],
    ]
    for (const tags of cases) {
      const native = selectInvalidatedBy(state, api.reducerPath, tags, api)
      const fallback = selectInvalidatedBy(state, api.reducerPath, tags)
      expect(fallback.toSorted()).toEqual(native.toSorted())
    }
    expect(
      selectInvalidatedBy(state, api.reducerPath, [{ type: "Post" }])
    ).toHaveLength(3)
  })
})
