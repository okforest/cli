import type { Finding } from "./types.js"

/** Reported once for the tree, on whichever file comes first by path, so an
 * added file can move it: matched wherever it is. */
const ON_ANY_FILE: ReadonlySet<string> = new Set(["okforest/undeclared-type"])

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
  return findings.map((finding) => {
    const key = keyOf(finding, renamed.get(finding.file) ?? finding.file)
    const count = left.get(key) ?? 0
    if (count === 0) return finding
    left.set(key, count - 1)
    return { ...finding, existing: true }
  })
}

function keyOf({ ruleId, message }: Finding, file: string): string {
  const said = message
    .replace(/\[\d+\]/g, "[]")
    .replace(/\b(line|column) \d+/g, "$1")
    .replace(/\b\d+ concepts?(?: and )?/g, "")
  return JSON.stringify([ruleId, ON_ANY_FILE.has(ruleId) ? "" : file, said])
}
