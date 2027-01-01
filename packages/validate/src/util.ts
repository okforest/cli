import {
  type KeyPath,
  type MarkdownFile,
  okfVersionAtLeast,
  type Position,
  parseTimestamp,
} from "@okforest/okf"
import type { CheckContext } from "./types.js"

/** Whether a tree declares OKF 0.3 or later (spec §12): its rules apply.
 * A tree on 0.2, or no version (§12.1), keeps 0.2's. */
export function isOkf03(context: CheckContext): boolean {
  return okfVersionAtLeast(context.outline.okfVersion, "0.3")
}

/** An ISO 8601 date-time with an explicit UTC offset (spec §5), which
 * `parseTimestamp` reads as one instant. */
export function isDatetime(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^[\d-]+[Tt]\S+$/.test(value) &&
    parseTimestamp(value) !== undefined
  )
}

/** Whether a date-time {@link isDatetime} accepts is written in full, as RFC 3339 and so OKF 0.3 (§5)
 * require: with its seconds, and a colon in its offset. */
export function isFullDatetime(value: string): boolean {
  return /:\d{2}:\d{2}(?:\.\d+)?(?:[Zz]|[+-]\d{2}:\d{2})$/.test(value)
}

/** A real calendar date in `YYYY-MM-DD` form. */
export function isIsoDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && parseTimestamp(value) !== undefined
}

/** Where a frontmatter key is, falling back to the start of the file. */
export function at(file: Pick<MarkdownFile, "locate">, path: KeyPath): Position {
  return file.locate(path) ?? { line: 1, column: 1 }
}

/** Render a value briefly for a message. */
export function show(value: unknown): string {
  const text = typeof value === "string" ? value : asJson(value)
  return `\`${text && text.length > 60 ? `${text.slice(0, 57)}...` : text}\``
}

function asJson(value: unknown): string {
  if (typeof value === "number") return String(value)
  try {
    return JSON.stringify(value) ?? String(value)
  } catch {
    // YAML's aliases can make a list or mapping that holds itself.
    return Array.isArray(value) ? "[...]" : "{...}"
  }
}

export function describeType(value: unknown): string {
  if (value === null) return "null"
  if (Array.isArray(value)) return "a list"
  if (typeof value === "object") return "a mapping"
  return `a ${typeof value}`
}

/** Lowercase letters, digits, and hyphens: `Events_Table` → `events-table`. */
export function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
}
