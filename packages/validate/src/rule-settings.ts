import { editDistance, isRecord, type KeyPath, type TreeSettings } from "@okforest/okf"
import type { AdjustedRule, Rule, RuleOptions, Severity } from "./types.js"
import { describeType, show } from "./util.js"

/**
 * The `rules` setting (`.okforest/settings.yaml`): a tree's own severity for
 * a rule, or `off`, and the options a rule takes. Read once a run, for the
 * rules to follow (`Run`) and for `okforest/settings` and
 * `okforest/settings-keys` to report what's wrong with it. What's wrong is
 * left out, so its rule stays as it was.
 */
export interface RuleSettings {
  severity: ReadonlyMap<string, Severity | "off">
  options: ReadonlyMap<string, RuleOptions>
  problems: readonly RuleSettingProblem[]
}

export interface RuleSettingProblem {
  /** Whether it's a rule or an option this version doesn't know (a newer one
   * may), rather than a mistake in one it does. */
  unknown: boolean
  path: KeyPath
  message: string
}

const SEVERITIES = ["off", "info", "warning", "error"] as const
const RANK: Readonly<Record<Severity | "off", number>> = { off: 0, info: 1, warning: 2, error: 3 }

/** The rules that report mistakes in the settings, which can't hide them. */
const ALWAYS_ON: readonly string[] = ["okforest/settings", "okforest/settings-keys"]

/** The severities a tree may give a rule. What OKF requires stays an error,
 * or a tree that breaks OKF could pass. */
export function allowedSeverities(rule: Rule): readonly (Severity | "off")[] {
  if (rule.id.startsWith("okf/") && rule.severity === "error") return ["error"]
  if (ALWAYS_ON.includes(rule.id)) return SEVERITIES.filter((severity) => severity !== "off")
  return SEVERITIES
}

export function readRuleSettings(
  settings: TreeSettings | undefined,
  rules: readonly Rule[],
): RuleSettings {
  const severity = new Map<string, Severity | "off">()
  const options = new Map<string, RuleOptions>()
  const problems: RuleSettingProblem[] = []
  const wrong = (path: KeyPath, message: string) => problems.push({ unknown: false, path, message })
  const unknown = (path: KeyPath, message: string) =>
    problems.push({ unknown: true, path, message })
  const read = { severity, options, problems }

  const data = settings?.error ? undefined : settings?.data?.rules
  if (data === undefined) return read
  if (!isRecord(data)) {
    wrong(
      ["rules"],
      `\`rules\` must be a mapping of rules to severities (got ${describeType(data)}).`,
    )
    return read
  }

  const byId = new Map(rules.map((rule) => [rule.id, rule]))
  for (const [id, value] of Object.entries(data)) {
    const rule = byId.get(id)
    if (!rule) {
      const near = nearestRule(id, [...byId.keys()])
      unknown(
        ["rules", id],
        near
          ? `Unknown rule \`${id}\`: did you mean \`${near}\`? Unknown rules are ignored.`
          : `Unknown rule \`${id}\`, ignored. The rules are listed at https://www.okforest.ai/docs/rules/.`,
      )
      continue
    }

    const setSeverity = (path: KeyPath, given: unknown) => {
      const allowed = allowedSeverities(rule)
      const wanted = allowed.find((known) => known === given)
      if (wanted) {
        severity.set(id, wanted)
        return
      }
      if (allowed.length === 1) {
        wrong(
          path,
          `\`${id}\` can't be ${given === "" ? "empty" : show(given)}: OKF requires it, so it's always an error.`,
        )
      } else if (ALWAYS_ON.includes(id) && (given === "off" || given === false)) {
        wrong(path, `\`${id}\` can't be \`off\`: it finds mistakes in these settings.`)
      } else {
        const near = nearestSeverity(given, allowed)
        const hint = near ? `: did you mean \`${near}\`?` : ""
        const got = given === "" ? "" : ` (got ${show(given)}${hint})`
        wrong(path, `\`${id}\` must be one of ${allowed.map((s) => `\`${s}\``).join(", ")}${got}.`)
      }
    }

    if (!isRecord(value)) {
      setSeverity(["rules", id], value)
      continue
    }
    const known = ["severity", ...Object.keys(rule.options ?? {})]
    const given: Record<string, readonly string[]> = {}
    for (const [key, option] of Object.entries(value)) {
      const path = ["rules", id, key]
      if (key === "severity") {
        setSeverity(path, option)
      } else if (!known.includes(key)) {
        const near = nearest(key, known)
        unknown(
          path,
          near
            ? `Unknown option \`${key}\` for \`${id}\`: did you mean \`${near}\`? Unknown options are ignored.`
            : `Unknown option \`${key}\` for \`${id}\`, ignored. It takes ${known.map((k) => `\`${k}\``).join(", ")}.`,
        )
      } else if (!Array.isArray(option)) {
        wrong(path, `\`${key}\` must be a list of globs (got ${describeType(option)}).`)
      } else {
        const isGlob = (glob: unknown): glob is string =>
          typeof glob === "string" && glob.trim() !== ""
        option.forEach((glob, i) => {
          if (!isGlob(glob)) wrong([...path, i], `Each \`${key}\` entry must be a glob string.`)
        })
        const globs = option.filter(isGlob)
        if (globs.length > 0) given[key] = globs
      }
    }
    if (Object.keys(given).length > 0) options.set(id, given)
  }
  return read
}

/** The candidate nearest to a mistyped word, if any is close: at most two
 * edits away, or one when either is short. */
function nearest(word: string, candidates: readonly string[]): string | undefined {
  const typed = word.toLowerCase()
  for (const edits of [0, 1, 2]) {
    const near = candidates.find(
      (candidate) =>
        (edits < 2 || Math.min(typed.length, candidate.length) > 5) &&
        editDistance(typed, candidate, edits) <= edits,
    )
    if (near !== undefined) return near
  }
  return undefined
}

/** `warn` for `warning`, `OFF` for `off`, or `false`, which is how some YAML
 * reads `off`. */
function nearestSeverity(
  given: unknown,
  allowed: readonly (Severity | "off")[],
): string | undefined {
  if (given === false) return allowed.find((severity) => severity === "off")
  if (typeof given !== "string" || given === "") return undefined
  const word = given.toLowerCase()
  return allowed.find((severity) => severity.startsWith(word)) ?? nearest(word, allowed)
}

/** The rule whose name is nearest to one mistyped. Its set (`okf/` or
 * `okforest/`) may be the other, or missing. */
function nearestRule(id: string, ids: readonly string[]): string | undefined {
  const nameOf = (rule: string) => rule.slice(rule.lastIndexOf("/") + 1)
  const near = nearest(nameOf(id), ids.map(nameOf))
  return near && ids.find((known) => nameOf(known) === near)
}

/**
 * What a tree's settings relax, in a few words, for a summary to end with, so
 * "No problems" isn't misread: `2 rules relaxed in .okforest/settings.yaml (1
 * off, 1 lowered)`. Undefined when they relax none; raising a rule doesn't.
 */
export function relaxedSummary(adjusted: readonly AdjustedRule[]): string | undefined {
  const off = adjusted.filter((rule) => rule.severity === "off")
  const on = adjusted.filter((rule) => rule.severity !== "off")
  const lowered = on.filter((rule) => RANK[rule.severity] < RANK[rule.defaultSeverity])
  const excepted = on.filter((rule) => rule.options)
  const count = new Set([...off, ...lowered, ...excepted]).size
  if (count === 0) return undefined
  const parts = [
    off.length > 0 ? `${off.length} off` : "",
    lowered.length > 0 ? `${lowered.length} lowered` : "",
    excepted.length > 0 ? `${excepted.length} with exceptions` : "",
  ]
  return `${count} rule${count === 1 ? "" : "s"} relaxed in .okforest/settings.yaml (${parts.filter(Boolean).join(", ")})`
}
