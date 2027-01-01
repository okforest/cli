import type { Status, Tree, TrustTier } from "./types.js"

/** A value in use and how many concepts use it. */
export interface Count {
  value: string
  count: number
}

/** Values that are probably meant to be the same thing. */
export interface NearDuplicates {
  field: "type" | "tag" | "key"
  /** The variants, most used first. */
  values: Count[]
  /** Why they were grouped: identical apart from case and punctuation,
   * singular versus plural, or a small spelling difference. */
  reasons: ("case-or-punctuation" | "plural" | "spelling")[]
}

/** The metadata inventory: every type, tag, and frontmatter key in use. */
export interface Inventory {
  concepts: number
  /** Concepts with no usable `type`. */
  untyped: number
  types: Count[]
  tags: Count[]
  /** Top-level frontmatter keys. */
  keys: Count[]
  /** Concepts by status; `unrecognized` counts values OKF doesn't define. */
  statuses: Record<Status | "unrecognized", number>
  trustTiers: Record<TrustTier, number>
  /** Concepts past their `stale_after` instant. */
  stale: number
  nearDuplicates: NearDuplicates[]
}

/** Build the metadata inventory of a tree. Deterministic: no model calls. */
export function buildInventory(tree: Tree, options: { now?: Date } = {}): Inventory {
  const now = options.now ?? new Date()
  const types = new Map<string, number>()
  const tags = new Map<string, number>()
  const keys = new Map<string, number>()
  const statuses: Record<Status | "unrecognized", number> = {
    draft: 0,
    stable: 0,
    deprecated: 0,
    unrecognized: 0,
  }
  const trustTiers: Record<TrustTier, number> = {
    unverified: 0,
    "machine-confirmed": 0,
    "human-reviewed": 0,
  }
  let untyped = 0
  let stale = 0
  const bump = (map: Map<string, number>, value: string) =>
    map.set(value, (map.get(value) ?? 0) + 1)

  for (const concept of tree.concepts) {
    if (concept.type) bump(types, concept.type)
    else untyped++
    for (const tag of new Set(concept.tags)) bump(tags, tag)
    for (const key of Object.keys(concept.frontmatter ?? {})) bump(keys, key)
    statuses[concept.status]++
    trustTiers[concept.trustTier]++
    if (concept.isStale(now)) stale++
  }

  const typeCounts = sorted(types)
  const tagCounts = sorted(tags)
  const keyCounts = sorted(keys)
  return {
    concepts: tree.concepts.length,
    untyped,
    types: typeCounts,
    tags: tagCounts,
    keys: keyCounts,
    statuses,
    trustTiers,
    stale,
    nearDuplicates: [
      ...findNearDuplicates(typeCounts, "type"),
      ...findNearDuplicates(tagCounts, "tag"),
      ...findNearDuplicates(keyCounts, "key"),
    ],
  }
}

/** Most used first; ties in code-point order, so output is the same on every machine. */
function sorted(map: Map<string, number>): Count[] {
  return [...map]
    .map(([value, count]) => ({ value, count }))
    .sort((a, b) => b.count - a.count || (a.value < b.value ? -1 : a.value > b.value ? 1 : 0))
}

/**
 * Group values that are likely variants of one another, using string
 * comparison only (semantic synonyms such as `Client` and `Customer` need a
 * declared registry or an AI suggestion):
 *
 * - case and punctuation: `SaaS Application`, `saas-application`;
 * - singular and plural: `Policy`, `Policies`;
 * - spelling: an edit distance of 1 (values of 5+ characters) or 2 (10+),
 *   two letters swapped counting as one (`Metirc`), unless one value
 *   contains the other, or their digits differ (`q1-goals`, `q2-goals`).
 */
export function findNearDuplicates(
  counts: readonly Count[],
  field: NearDuplicates["field"],
): NearDuplicates[] {
  const parent = counts.map((_, i) => i)
  const find = (i: number): number => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i] as number] as number
    return i
  }
  const reasons = new Map<number, Set<NearDuplicates["reasons"][number]>>()
  const union = (a: number, b: number, reason: NearDuplicates["reasons"][number]) => {
    const ra = find(a)
    const rb = find(b)
    const merged = new Set([...(reasons.get(ra) ?? []), ...(reasons.get(rb) ?? []), reason])
    if (ra !== rb) parent[rb] = ra
    reasons.set(ra, merged)
  }

  const folded = counts.map((c) => c.value.toLowerCase().replace(/[^\p{L}\p{N}]/gu, ""))
  const singular = folded.map(singularize)
  const digits = folded.map((word) => word.replace(/\D/g, ""))
  const letters = folded.map(letterSet)
  for (let i = 0; i < counts.length; i++) {
    for (let j = i + 1; j < counts.length; j++) {
      const a = folded[i] as string
      const b = folded[j] as string
      if (a === "" || b === "") continue
      if (a === b) union(i, j, "case-or-punctuation")
      else if (singular[i] === singular[j]) union(i, j, "plural")
      // A word added to the other (`active-users`, `inactive-users`) changes the
      // meaning rather than misspelling it, so containment is never a typo;
      // nor is another number (`fy2025`, `fy2026`).
      else if (digits[i] === digits[j]) {
        const shortest = Math.min(a.length, b.length)
        const allowed = shortest >= 10 ? 2 : shortest >= 5 ? 1 : 0
        // Most pairs are told apart by their letters alone: an edit takes at
        // most one away and brings at most one in.
        if (
          allowed === 0 ||
          Math.abs(a.length - b.length) > allowed ||
          bits((letters[i] as number) ^ (letters[j] as number)) > 2 * allowed
        ) {
          continue
        }
        // Grouped already, by spelling too: nothing to add.
        const root = find(i)
        if (root === find(j) && reasons.get(root)?.has("spelling")) continue
        if (editDistance(a, b, allowed) <= allowed && !a.includes(b) && !b.includes(a)) {
          union(i, j, "spelling")
        }
      }
    }
  }

  const groups = new Map<number, number[]>()
  counts.forEach((_, i) => {
    const root = find(i)
    const members = groups.get(root)
    if (members) members.push(i)
    else groups.set(root, [i])
  })
  const order = ["case-or-punctuation", "plural", "spelling"] as const
  return [...groups]
    .filter(([, members]) => members.length > 1)
    .map(([root, members]) => ({
      field,
      values: members.map((i) => counts[i] as Count),
      reasons: order.filter((r) => reasons.get(root)?.has(r)),
    }))
}

/** The characters a word has, as a set of 32 bits: characters may share one. */
function letterSet(word: string): number {
  let set = 0
  for (let i = 0; i < word.length; i++) set |= 1 << (word.charCodeAt(i) % 32)
  return set
}

/** How many bits a number has set. */
function bits(value: number): number {
  let count = 0
  for (let rest = value; rest !== 0; rest &= rest - 1) count++
  return count
}

function singularize(word: string): string {
  if (word.endsWith("ies") && word.length > 4) return `${word.slice(0, -3)}y`
  if (/(?:ses|xes|zes|ches|shes)$/.test(word)) return word.slice(0, -2)
  if (word.endsWith("s") && !word.endsWith("ss") && word.length > 3) return word.slice(0, -1)
  return word
}

/**
 * Edit distance: insertions, deletions, substitutions, and swaps of two
 * neighbouring characters (`Metirc`, `Metric`), each one edit (optimal
 * string alignment). Any distance over `limit` is `limit + 1`: it reads only
 * the cells within `limit` of the diagonal, since a path that strays further
 * costs more than that, and stops once a whole row is over (a row's smallest
 * value is at most one more than the row before's, so no later row, swaps
 * included, comes back under). Two long words that are nearly the same take
 * time in proportion to their length, not its square.
 */
export function editDistance(a: string, b: string, limit: number): number {
  const over = limit + 1
  if (Math.abs(a.length - b.length) > limit) return over
  // What both start and end with costs nothing.
  let start = 0
  while (start < a.length && start < b.length && a[start] === b[start]) start++
  let end = 0
  const rest = Math.min(a.length, b.length) - start
  while (end < rest && a[a.length - 1 - end] === b[b.length - 1 - end]) end++
  return distanceWithin(a.slice(start, a.length - end), b.slice(start, b.length - end), limit)
}

function distanceWithin(a: string, b: string, limit: number): number {
  const over = limit + 1
  if (a === "" || b === "") return Math.min(a.length + b.length, over)
  let before: number[] = []
  // Row 0, as far as the rows after it read.
  let previous = Array.from({ length: Math.min(b.length, over) + 1 }, (_, j) => j)
  let current: number[] = []
  for (let i = 1; i <= a.length; i++) {
    const first = Math.max(1, i - limit)
    const last = Math.min(b.length, i + limit)
    // The cells beside the ones read, which the next row reads too.
    current[first - 1] = first === 1 ? i : over
    current[last + 1] = over
    let rowMin = current[first - 1] as number
    for (let j = first; j <= last; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      let value = Math.min(
        (previous[j] as number) + 1,
        (current[j - 1] as number) + 1,
        (previous[j - 1] as number) + cost,
      )
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        value = Math.min(value, (before[j - 2] as number) + 1)
      }
      current[j] = value
      rowMin = Math.min(rowMin, value)
    }
    if (rowMin > limit) return over
    const spare = before
    before = previous
    previous = current
    current = spare
  }
  return Math.min(previous[b.length] as number, over)
}
