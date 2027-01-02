import type { Finding } from "./types.js"

/** Reported once for the tree, on whichever file comes first by path, so an
 * added file can move it: matched wherever it is. */
const ON_ANY_FILE: ReadonlySet<string> = new Set(["okforest/undeclared-type"])

/** No finding's file. */
const NO_FILE = ""

/**
 * A change's findings, with those the tree had before it marked `existing`, so
 * a check can fail for only what the change brings. `before` is what the same
 * rules found on the tree before the change; `renamed` gives the earlier path
 * of each file the change moved, by its path now.
 *
 * Findings match by file, rule, and message, and are counted: of two alike
 * where there was one, one is new. Never by line, nor by what a message says
 * of other lines or pages (`on line 4`, `sources[1]`, `2 concepts`), which
 * unrelated edits change.
 *
 * Check both with the settings, type schemas, and templates the change leaves,
 * and the same `now`, or what those alone change looks new.
 */
export function markExisting<T extends Finding>(
  findings: readonly T[],
  before: readonly Finding[],
  renamed: ReadonlyMap<string, string> = new Map(),
): T[] {
  const left = new Map<string, number>()
  for (const finding of before) {
    const key = keyOf(finding, finding.file)
    left.set(key, (left.get(key) ?? 0) + 1)
  }
  const moved = new Set(renamed.values())
  return findings.map((finding) => {
    const from = renamed.get(finding.file)
    // A new file where a moved one was has nothing before it.
    const isNew = from === undefined && moved.has(finding.file)
    const key = keyOf(finding, isNew ? NO_FILE : (from ?? finding.file))
    const count = left.get(key) ?? 0
    if (count === 0) return finding
    left.set(key, count - 1)
    return { ...finding, existing: true }
  })
}

/** What messages say that other edits change. */
const ELSEWHERE: readonly (readonly [RegExp, string])[] = [
  // Places in a list: a second check makes `verified.at` `verified[0].at`.
  [/\[\d+\]/g, ""],
  [/\bat indexes \d+ and \d+/g, ""],
  [/\b(line|column) \d+/g, "$1"],
  // How many concepts use a type or tag.
  [/\(\d+ concepts?(?: and )?/g, "("],
  // The page's other sources.
  [/(?<=matches no `sources` id) \(.*\)/g, ""],
  // Where a link leads from the folder its page is in.
  [/ \(looked for `[^`]*`\)/g, ""],
]

function keyOf({ ruleId, message }: Finding, file: string): string {
  const said = ELSEWHERE.reduce((text, [pattern, by]) => text.replace(pattern, by), message)
  return JSON.stringify([ruleId, ON_ANY_FILE.has(ruleId) ? "" : file, said])
}
