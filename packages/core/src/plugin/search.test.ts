import { describe, expect, it } from "vitest"
import { createSearchMatcher, getSearchTokens } from "./search"

describe("createSearchMatcher (fuzzy)", () => {
  it("matches everything when the query is empty or whitespace", () => {
    expect(createSearchMatcher("").matches("listPosts")).toBe(true)
    expect(createSearchMatcher("   ").matches("listPosts")).toBe(true)
  })

  it("still matches plain substrings, so it is a superset of a substring filter", () => {
    expect(createSearchMatcher("post").matches("addPost")).toBe(true)
    expect(createSearchMatcher("listp").matches("listPostsFlaky")).toBe(true)
  })

  it("matches acronyms, which a substring filter would miss", () => {
    expect(createSearchMatcher("lpf").matches("listPostsFlaky")).toBe(true)
  })

  it("does not match unrelated text", () => {
    expect(createSearchMatcher("zzz").matches("listPosts")).toBe(false)
  })

  it("passes when any one of several fields matches", () => {
    // Endpoint name misses, serialized args hit.
    expect(createSearchMatcher("3").matches("getPost", "getPost(3)")).toBe(true)
  })

  it("ignores undefined fields rather than throwing", () => {
    expect(createSearchMatcher("post").matches(undefined, "addPost")).toBe(true)
    expect(createSearchMatcher("post").matches(undefined)).toBe(false)
  })
})

describe("createSearchMatcher (regex)", () => {
  it("matches on a compiled pattern, case-insensitively", () => {
    const matcher = createSearchMatcher("^list.*Flaky$", "regex")
    expect(matcher.invalid).toBe(false)
    expect(matcher.matches("listPostsFlaky")).toBe(true)
    expect(matcher.matches("LISTPOSTSFLAKY")).toBe(true)
    expect(matcher.matches("listPosts")).toBe(false)
  })

  it("is stricter than fuzzy: an acronym no longer matches", () => {
    expect(createSearchMatcher("lpf", "regex").matches("listPostsFlaky")).toBe(
      false
    )
  })

  // Typing a pattern goes through invalid intermediate states like `(`, and
  // blanking the list mid-keystroke would be worse than showing everything.
  it("flags an uncompilable pattern and matches everything rather than filtering", () => {
    const matcher = createSearchMatcher("(unclosed", "regex")
    expect(matcher.invalid).toBe(true)
    expect(matcher.matches("anything at all")).toBe(true)
  })

  it("treats regex metacharacters literally in fuzzy mode", () => {
    // `(` would be a syntax error as a pattern; fuzzy must not care.
    expect(createSearchMatcher("(").invalid).toBe(false)
  })
})

describe("getSearchTokens", () => {
  it("lowercases keys and primitive values, but not array indices", () => {
    const tokens = getSearchTokens({ Title: "Hello", tags: ["A", 2], ok: true })
    expect(tokens).toEqual(
      expect.arrayContaining(["title", "hello", "tags", "a", "2", "ok", "true"])
    )
    expect(tokens).not.toContain("0")
  })

  it("returns a single token for a primitive root", () => {
    expect(getSearchTokens("Boom")).toEqual(["boom"])
    expect(getSearchTokens(undefined)).toEqual(["undefined"])
  })

  it("survives cycles and walks Maps, Sets, Errors and Dates", () => {
    const obj: Record<string, unknown> = {
      map: new Map([["k", "mapped"]]),
      set: new Set(["setted"]),
      error: new Error("kaput"),
      when: new Date("2026-01-02T00:00:00.000Z"),
    }
    obj.self = obj
    const tokens = getSearchTokens(obj)
    expect(tokens).toEqual(
      expect.arrayContaining([
        "k",
        "mapped",
        "setted",
        "kaput",
        "2026-01-02t00:00:00.000z",
      ])
    )
  })

  it("caches per object identity, so the walk is paid once per version", () => {
    const data = { a: "x" }
    expect(getSearchTokens(data)).toBe(getSearchTokens(data))
    expect(getSearchTokens({ a: "x" })).not.toBe(getSearchTokens(data))
  })
})

describe("matchesTokens", () => {
  const tokens = getSearchTokens({ title: "Learn RTK Query", id: 42 })

  it("is a literal substring in fuzzy mode, not an acronym match", () => {
    expect(createSearchMatcher("rtk q").matchesTokens(tokens)).toBe(true)
    expect(createSearchMatcher("RTK").matchesTokens(tokens)).toBe(true)
    expect(createSearchMatcher("lrq").matchesTokens(tokens)).toBe(false)
  })

  it("tests each token on its own in regex mode", () => {
    expect(createSearchMatcher("^4\\d$", "regex").matchesTokens(tokens)).toBe(
      true
    )
    // "title" and "learn rtk query" are separate tokens; nothing spans them.
    expect(
      createSearchMatcher("title.*learn", "regex").matchesTokens(tokens)
    ).toBe(false)
  })

  it("matches everything when empty, and flags itself empty", () => {
    const matcher = createSearchMatcher("  ")
    expect(matcher.empty).toBe(true)
    expect(matcher.matchesTokens([])).toBe(true)
  })
})
