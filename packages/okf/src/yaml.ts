import {
  type Document,
  isAlias,
  isMap,
  isScalar,
  isSeq,
  LineCounter,
  parseDocument,
  visit,
} from "yaml"
import type { Diagnostic, KeyPath, Position } from "./types.js"

export interface ParsedYaml {
  /** The value as plain JavaScript; `undefined` when there were errors. */
  value: unknown
  error?: Diagnostic
  locate(path: KeyPath): Position | undefined
}

/**
 * Parse YAML 1.2 (core schema), so unquoted timestamps such as
 * `2026-06-30T14:00:00Z` stay strings and can be checked as written, and
 * `yes`/`no` are not booleans. Duplicate keys are errors: consumers disagree
 * on which value wins, so the data is ambiguous. Never throws: aliases that
 * can't be read (to an anchor that isn't set, or so many that they'd fill the
 * memory) are an error like any other.
 *
 * `firstLine` is the file line where `source` begins, so positions are
 * reported relative to the whole file.
 */
export function parseYaml(source: string, firstLine: number): ParsedYaml {
  const lineCounter = new LineCounter()
  const doc = parseDocument(source, {
    lineCounter,
    prettyErrors: false,
    uniqueKeys: true,
    version: "1.2",
    schema: "core",
  })
  const at = (offset: number): Position => {
    const { line, col } = lineCounter.linePos(offset)
    return { line: line + firstLine - 1, column: col }
  }

  // A key is found where it's written: through an alias (`diagrams: *shared`)
  // to its anchor, and by the text JavaScript reads it as (`2:` is `"2"`).
  const locate = (path: KeyPath): Position | undefined => {
    let node: unknown = doc.contents
    let offset: number | undefined
    for (const segment of path) {
      if (isAlias(node)) node = node.resolve(doc)
      if (typeof segment === "number" && isSeq(node)) {
        node = node.items[segment]
        offset = (node as { range?: [number, number, number] } | undefined)?.range?.[0]
      } else if (isMap(node)) {
        const pair = node.items.find(
          (p) => isScalar(p.key) && String(p.key.value) === String(segment),
        )
        if (!pair) return undefined
        offset = (pair.key as { range?: [number, number, number] }).range?.[0]
        node = pair.value
      } else {
        return undefined
      }
      if (node === undefined && offset === undefined) return undefined
    }
    return offset === undefined ? undefined : at(offset)
  }

  const first = doc.errors[0]
  if (first) {
    const { line, column } = at(first.pos[0])
    return { value: undefined, error: { message: first.message, line, column }, locate }
  }
  try {
    return { value: doc.toJS({ maxAliasCount: 100 }), locate }
  } catch (cause) {
    return { value: undefined, error: aliasError(doc, cause, at), locate }
  }
}

/** Why a document that parses has no value: its aliases. An unset one is
 * often text that starts with `*`, as in `title: *Important*`. */
function aliasError(
  doc: Document.Parsed,
  cause: unknown,
  at: (offset: number) => Position,
): Diagnostic {
  const reason = cause instanceof Error ? cause.message : String(cause)
  if (reason.startsWith("Excessive alias count")) {
    const start = at(doc.contents?.range?.[0] ?? 0)
    return { message: "Too many aliases (`*name`): write their values out.", ...start }
  }
  const anchors = new Set<string>()
  let unset: { source: string; offset: number } | undefined
  visit(doc, {
    Node(_key, node) {
      if (isAlias(node)) {
        if (anchors.has(node.source)) return undefined
        unset = { source: node.source, offset: node.range?.[0] ?? 0 }
        return visit.BREAK
      }
      if (node.anchor) anchors.add(node.anchor)
      return undefined
    },
  })
  if (!unset) return { message: reason, ...at(0) }
  return {
    message: `\`*${unset.source}\` is an alias for \`&${unset.source}\`, which isn't set before it. If it's text, put it in quotes.`,
    ...at(unset.offset),
  }
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}
