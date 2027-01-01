import type { Source, Status, TrustTier, Verification } from "./types.js"
import { isRecord } from "./yaml.js"

/** The statuses OKF defines (spec §5.4). */
const STATUSES: readonly Status[] = ["draft", "stable", "deprecated"]

/** Lifecycle status (spec §5.4): absent (or null, or blank, §11.2) means
 * `stable`; a value OKF doesn't define is `unrecognized`, which isn't
 * `stable`, so filters to current knowledge leave it out. */
export function deriveStatus(value: unknown): Status | "unrecognized" {
  if (isAbsent(value)) return "stable"
  return STATUSES.includes(value as Status) ? (value as Status) : "unrecognized"
}

/** Whether a value is one of the statuses OKF defines. */
export function isStatus(value: unknown): value is Status {
  return STATUSES.includes(value as Status)
}

const TIMESTAMP =
  /^(\d{4})-(\d{2})-(\d{2})(?:[Tt ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d+))?)?(?:[Zz]|([+-])(\d{2}):?(\d{2})))?$/

/**
 * A timestamp as OKF writes it (spec §5): a date-time with an offset, or a
 * date only, which is the start of that day in UTC. Milliseconds since the
 * epoch, or undefined for any other form (a date-time without an offset, a
 * date that doesn't exist, a number).
 *
 * It reads every form that says one instant, not only RFC 3339's, which OKF
 * 0.3 requires: 0.2 asked for ISO 8601, which may leave out the seconds and
 * the offset's colon. So whatever `okf/datetime` accepts is read here.
 */
export function parseTimestamp(value: unknown): number | undefined {
  if (typeof value !== "string") return undefined
  const match = TIMESTAMP.exec(value.trim())
  if (!match) return undefined
  const part = (group: number) => Number(match[group] ?? 0)
  // Not Date.UTC, which takes the years 0 to 99 as 1900 to 1999.
  const day = new Date(0)
  day.setUTCFullYear(part(1), part(2) - 1, part(3))
  if (day.getUTCMonth() !== part(2) - 1 || day.getUTCDate() !== part(3)) return undefined
  const [hour, minute, second] = [part(4), part(5), part(6)]
  // A leap second, `23:59:60`, is the start of the next minute.
  if (hour > 23 || minute > 59 || second > 60) return undefined
  const [offsetHour, offsetMinute] = [part(9), part(10)]
  if (offsetHour > 23 || offsetMinute > 59) return undefined
  const offset = (offsetHour * 60 + offsetMinute) * (match[8] === "-" ? -1 : 1)
  const milliseconds = Number((match[7] ?? "").slice(0, 3).padEnd(3, "0"))
  return day.getTime() + ((hour * 60 + minute - offset) * 60 + second) * 1000 + milliseconds
}

/**
 * Verification events (spec §5.2). A bare `{ by, at }` mapping is a
 * one-element list; entries without a string `by` are skipped. `at` is kept
 * as written: {@link currentVerifications} needs it to count an event.
 */
export function normalizeVerified(value: unknown): Verification[] {
  const entries = Array.isArray(value) ? value : value === undefined ? [] : [value]
  return entries.flatMap((entry) =>
    isRecord(entry) && typeof entry.by === "string" && entry.by !== ""
      ? [{ by: entry.by, ...(typeof entry.at === "string" ? { at: entry.at } : {}) }]
      : [],
  )
}

/**
 * The verification events that count (spec §5.3): those with a timestamp
 * `at` on or after `generated.at`, the last change to the content, or every
 * timed event when there's no such change to compare with. An event without
 * a readable `at` never counts (§5.2).
 */
export function currentVerifications(
  verified: readonly Verification[],
  generatedAt?: unknown,
): Verification[] {
  const changed = parseTimestamp(generatedAt)
  return verified.filter((v) => {
    const at = parseTimestamp(v.at)
    return at !== undefined && (changed === undefined || at >= changed)
  })
}

/** Trust tier (spec §5.3), from the current verification events only, so a
 * page an agent rewrote after a person's review isn't human-reviewed until
 * someone confirms it again: a current `human:` verifier ⇒ human-reviewed;
 * other current verifiers only ⇒ machine-confirmed; none ⇒ unverified. */
export function deriveTrustTier(
  verified: readonly Verification[],
  generatedAt?: unknown,
): TrustTier {
  const current = currentVerifications(verified, generatedAt)
  if (current.some((v) => v.by.startsWith("human:"))) return "human-reviewed"
  return current.length > 0 ? "machine-confirmed" : "unverified"
}

/** Whether `now >= staleAfter` (spec §5.5). Absent (or null, or blank) is
 * never stale; a value that isn't a timestamp is never fresh, since it can't
 * say the content is still current. */
export function isStaleAt(staleAfter: unknown, now: Date): boolean {
  if (isAbsent(staleAfter)) return false
  const instant = parseTimestamp(staleAfter)
  return instant === undefined || now.getTime() >= instant
}

/** `sources` entries (spec §5.1): a bare mapping is a one-element list
 * (§11.2). Fields hold the values as written when they have the expected
 * type. */
export function normalizeSources(value: unknown): Source[] {
  const entries = Array.isArray(value) ? value : isRecord(value) ? [value] : []
  return entries.filter(isRecord).map((entry) => {
    const source: Source = {}
    if (typeof entry.id === "string") source.id = entry.id
    if (typeof entry.resource === "string") source.resource = entry.resource
    if (typeof entry.title === "string") source.title = entry.title
    if (typeof entry.author === "string") source.author = entry.author
    if (typeof entry.usage_count === "number") source.usageCount = entry.usage_count
    if (typeof entry.last_modified === "string") source.lastModified = entry.last_modified
    return source
  })
}

/** Whether a value counts as absent (spec §11.2): undefined, null, an empty
 * or blank string, or an empty list. */
export function isAbsent(value: unknown): boolean {
  return (
    value === undefined ||
    value === null ||
    (typeof value === "string" && value.trim() === "") ||
    (Array.isArray(value) && value.length === 0)
  )
}
