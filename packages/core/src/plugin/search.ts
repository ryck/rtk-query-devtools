import { rankItem } from "@tanstack/match-sorter-utils"

export const SEARCH_MODES = ["fuzzy", "regex"] as const
export type SearchMode = (typeof SEARCH_MODES)[number]

/**
 * What the list search looks at. `key` is the identity of an entry (endpoint
 * name and serialized args); `data` is what it holds, the payload and error;
 * `all` is either. Mirrors TanStack Query devtools' Key / Data / All toggle.
 */
export const SEARCH_SCOPES = ["key", "data", "all"] as const
export type SearchScope = (typeof SEARCH_SCOPES)[number]

export interface SearchMatcher {
  /**
   * True when a regex pattern failed to compile. The list stays unfiltered in
   * that case and the toggle marks itself errored, rather than the panel
   * blanking out while you're mid-way through typing a pattern.
   */
  invalid: boolean
  /** True when there is no query, so every entry matches. */
  empty: boolean
  /** Matches when *any* field does: endpoint name or serialized args, say. */
  matches: (...fields: Array<string | undefined>) => boolean
  /**
   * Matches against the tokens of a value, from `getSearchTokens`. Fuzzy mode
   * is a literal, case-insensitive substring here rather than a fuzzy rank:
   * acronym matching over thousands of payload strings finds something in
   * nearly everything, which makes the filter useless.
   */
  matchesTokens: (tokens: readonly string[]) => boolean
}

const MATCH_ALL: SearchMatcher = {
  invalid: false,
  empty: true,
  matches: () => true,
  matchesTokens: () => true,
}

/**
 * Built once per render rather than per row, so a regex is compiled a single
 * time no matter how many entries are filtered through it.
 *
 * Fuzzy is the default and matches TanStack Query devtools' behaviour:
 * typing `lpf` finds `listPostsFlaky`, which a substring match would miss.
 */
export function createSearchMatcher(
  query: string,
  mode: SearchMode = "fuzzy"
): SearchMatcher {
  const trimmed = query.trim()
  if (!trimmed) return MATCH_ALL

  if (mode === "regex") {
    let pattern: RegExp
    try {
      pattern = new RegExp(trimmed, "i")
    } catch {
      return { ...MATCH_ALL, invalid: true, empty: false }
    }
    return {
      invalid: false,
      empty: false,
      matches: (...fields) =>
        fields.some((f) => f !== undefined && pattern.test(f)),
      matchesTokens: (tokens) => tokens.some((t) => pattern.test(t)),
    }
  }

  const term = trimmed.toLowerCase()
  return {
    invalid: false,
    empty: false,
    matches: (...fields) =>
      fields.some((f) => f !== undefined && rankItem(f, trimmed).passed),
    matchesTokens: (tokens) => tokens.some((t) => t.includes(term)),
  }
}

/**
 * Deep enough for any real payload, shallow enough that a pathological one
 * can't run the walk away.
 */
const MAX_TOKEN_DEPTH = 64

const tokenCache = new WeakMap<object, readonly string[]>()

/**
 * Every key and primitive value in `value`, lowercased, for searching cache
 * data. Cached per object: RTK Query's state is Immer-produced, so a `data`
 * object keeps its identity until it actually changes and the walk is paid
 * once per version of the data, not once per keystroke. TanStack's devtools
 * have no such guarantee and time-slice the same work instead.
 *
 * Keys are included so `id` finds entries that have an `id` field at all.
 * Cycle-safe; each object is visited once, at its shallowest depth.
 */
export function getSearchTokens(value: unknown): readonly string[] {
  const own = primitiveToken(value)
  if (own !== undefined) return [own]
  if (typeof value !== "object" || value === null) return []

  const cached = tokenCache.get(value)
  if (cached) return cached

  const tokens: string[] = []
  const seen = new Set<object>([value])
  const queue: Array<{ value: object; depth: number }> = [{ value, depth: 0 }]
  // Iterating a growing array visits the entries pushed along the way.
  for (const item of queue) {
    for (const [key, child] of searchableEntries(item.value)) {
      if (key !== undefined) tokens.push(key.toLowerCase())
      const token = primitiveToken(child)
      if (token !== undefined) {
        tokens.push(token)
      } else if (
        typeof child === "object" &&
        child !== null &&
        item.depth < MAX_TOKEN_DEPTH &&
        !seen.has(child)
      ) {
        seen.add(child)
        queue.push({ value: child, depth: item.depth + 1 })
      }
    }
  }
  tokenCache.set(value, tokens)
  return tokens
}

/** Lowercased text of a primitive, Date or RegExp; `undefined` otherwise. */
function primitiveToken(value: unknown): string | undefined {
  if (value === null) return "null"
  switch (typeof value) {
    case "string":
      return value.toLowerCase()
    case "number":
    case "boolean":
    case "bigint":
    case "undefined":
      return String(value)
    case "object":
      if (value instanceof Date)
        return Number.isNaN(value.getTime())
          ? "invalid date"
          : value.toISOString().toLowerCase()
      if (value instanceof RegExp) return String(value).toLowerCase()
      return undefined
    default:
      return undefined
  }
}

/**
 * `[key, value]` pairs as the JSON tree shows them. Array indices and Set
 * positions carry no key: searching `1` should not match every second row.
 */
function searchableEntries(
  value: object
): Iterable<[string | undefined, unknown]> {
  if (Array.isArray(value)) return value.map((v) => [undefined, v])
  if (value instanceof Set) return Array.from(value, (v) => [undefined, v])
  if (value instanceof Map)
    return Array.from(value, ([k, v]) => [primitiveToken(k), v])
  if (value instanceof Error) {
    return [
      ["name", value.name],
      ["message", value.message],
      ...Object.entries(value),
    ]
  }
  return Object.entries(value)
}
