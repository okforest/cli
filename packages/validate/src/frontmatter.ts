import { type OutputUnit, type SchemaDraft, Validator } from "@cfworker/json-schema"
import { isRecord, type KeyPath, OKF_FIELDS, type TypeSchema } from "@okforest/okf"
import { type LinearRegExp, linearRegExp, UnsupportedPatternError } from "./linear.js"
import { describeType, show } from "./util.js"

/** Maximum total NFA states across all distinct patterns in one schema,
 * capping both runtime and memory on schemas with many large patterns. */
export const MAX_SCHEMA_STATES = 25_000

/** Maximum total NFA expansion steps across all distinct patterns in one
 * schema, capping total edges on schemas with many edge-heavy patterns. */
export const MAX_SCHEMA_WORK = 4 * MAX_SCHEMA_STATES

/** Maximum subschema evaluations in a single frontmatter validation, stopping
 * exponential `$ref` + `allOf`/`anyOf`/`oneOf` DAGs from hanging (#131). */
export const MAX_VALIDATION_STEPS = 100_000

/** Maximum findings reported for one concept's frontmatter, so a schema that
 * multiplies failures can't flood memory or output. */
export const MAX_FINDINGS = 500

/** Maximum `enum` values listed in one finding message before summarizing the rest. */
const MAX_ENUM_SHOWN = 20

/**
 * A concept's frontmatter checked against its type's JSON Schema
 * (`.okforest/types/<type>.schema.json`), as `okforest/type-schema` checks
 * it, for anything that checks frontmatter before it's a file: a form that
 * edits a concept, say, which can show each finding beside its field. It
 * ships on its own (`@okforest/validate/frontmatter`), without the other
 * rules, the YAML parser, or Markdown.
 */

/** A finding about a concept's frontmatter against its type's schema. */
export interface FrontmatterFinding {
  /** The key it's about: the one with the wrong value, the one the type
   * doesn't have, or the one missing (`missing`). Empty for the frontmatter
   * as a whole. */
  path: KeyPath
  /** What's wrong, as `okforest/type-schema` says it. */
  message: string
  /** Whether `path` is a key the frontmatter lacks, so it's written nowhere. */
  missing?: true
}

/** A type schema the validator can use, for the type named by its title. */
export interface UsableSchema {
  path: string
  data: Record<string, unknown>
}

/** Why a type schema file can't be used, at its file and (when known) its
 * 1-based line and column, as `okforest/type-schema` reports it. */
export interface SchemaProblem {
  /** Bundle-relative path of the schema file. */
  file: string
  /** The JSON key the problem is about; empty for the file as a whole or a
   * JSON syntax error. */
  path: KeyPath
  message: string
  line?: number
  column?: number
}

/** The tree's usable type schemas by type, and any problems in the others. */
export interface UsableSchemas {
  usable: Map<string, UsableSchema>
  problems: SchemaProblem[]
}

/**
 * The tree's usable type schemas by type, and any problems in the others, as
 * `okforest/type-schema` decides them: valid JSON objects with a `title`,
 * `type` absent or `"object"`, the first file by path for each `title` (even
 * when that first file has an unresolvable `$ref` or an unusable pattern),
 * every `$ref` resolving within the schema, and every `pattern` and
 * `patternProperties` key compilable by {@link linearRegExp}.
 */
export function usableSchemas(types: readonly TypeSchema[]): UsableSchemas {
  const usable = new Map<string, UsableSchema>()
  const problems: SchemaProblem[] = []
  const firstPath = new Map<string, string>()
  const ordered = [...types].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))
  for (const schema of ordered) {
    const problem = (path: KeyPath, message: string) =>
      problems.push({
        file: schema.path,
        path,
        ...(schema.locate(path) ?? { line: 1, column: 1 }),
        message,
      })
    if (schema.error) {
      problems.push({ file: schema.path, path: [], ...schema.error })
      continue
    }
    const data = schema.data
    if (!isRecord(data)) {
      problem([], `A type schema must be a JSON object (got ${describeType(data)}).`)
      continue
    }
    if (schema.name === undefined) {
      problem(
        data.title === undefined ? [] : ["title"],
        "A type schema needs a `title`: the type it's for, as concepts write it in `type`.",
      )
      continue
    }
    if (data.type !== undefined && data.type !== "object") {
      problem(
        ["type"],
        `A type schema describes frontmatter, which is a mapping: its \`type\` must be \`object\`, not ${show(data.type)}.`,
      )
      continue
    }
    const earlier = firstPath.get(schema.name)
    if (earlier) {
      problem(
        ["title"],
        `${earlier} is already the schema for ${show(schema.name)}; a type has one schema.`,
      )
      continue
    }
    firstPath.set(schema.name, schema.path)
    let dangling: { ref: string; path: KeyPath } | undefined
    try {
      dangling = refsIn(data).find(({ ref }) => follow(data, ref) === NOWHERE)
    } catch {
      problem(
        [],
        "This schema is too deep to check: its values nest, or its `$ref`s lead to one another, thousands deep.",
      )
      continue
    }
    if (dangling) {
      problem(
        dangling.path,
        dangling.ref.startsWith("#")
          ? `\`$ref\` ${show(dangling.ref)} leads nowhere in this schema.`
          : `\`$ref\` ${show(dangling.ref)} can't be followed: a type schema refers only within itself (\`#/$defs/...\`).`,
      )
      continue
    }
    let badPattern: { path: KeyPath; message: string } | undefined
    const seenPatterns = new Set<string>()
    let totalStates = 0
    let totalWork = 0
    for (const { pattern, getPath } of patternsIn(data)) {
      if (typeof pattern !== "string") {
        badPattern = {
          path: getPath(),
          message: `\`pattern\` must be a string (got ${describeType(pattern)}).`,
        }
        break
      }
      if (seenPatterns.has(pattern)) continue
      try {
        const compiled = linearRegExp(pattern)
        totalStates += compiled.states
        totalWork += compiled.work
        if (totalStates > MAX_SCHEMA_STATES) {
          badPattern = {
            path: getPath(),
            message: `This schema's patterns together expand to more than ${MAX_SCHEMA_STATES.toLocaleString("en-US")} states.`,
          }
          break
        }
        if (totalWork > MAX_SCHEMA_WORK) {
          badPattern = {
            path: getPath(),
            message: `This schema's patterns together expand to more than ${MAX_SCHEMA_WORK.toLocaleString("en-US")} steps.`,
          }
          break
        }
        seenPatterns.add(pattern)
      } catch (cause) {
        badPattern = {
          path: getPath(),
          message:
            cause instanceof UnsupportedPatternError
              ? `Pattern ${show(pattern)} can't be checked in linear time: ${cause.message}.`
              : `Pattern ${show(pattern)} isn't a valid regular expression: ${(cause as Error).message.split("\n")[0]}`,
        }
        break
      }
    }
    if (badPattern) {
      problem(badPattern.path, badPattern.message)
      continue
    }
    usable.set(schema.name, { path: schema.path, data })
  }
  return { usable, problems }
}

/** Every `$ref` in a schema, with where it's written. */
function refsIn(value: unknown, path: KeyPath = []): { ref: string; path: KeyPath }[] {
  if (Array.isArray(value)) return value.flatMap((item, i) => refsIn(item, [...path, i]))
  if (!isRecord(value)) return []
  return Object.entries(value).flatMap(([key, item]) =>
    key === "$ref" && typeof item === "string"
      ? [{ ref: item, path: [...path, key] }]
      : refsIn(item, [...path, key]),
  )
}

/** Keywords whose value is a mapping of names to subschemas. */
const SCHEMA_MAPS = new Set([
  "properties",
  "$defs",
  "definitions",
  "dependentSchemas",
  "dependencies",
])

/** Keywords whose value is a single subschema (or, for `items`, an array of them). */
const SUBSCHEMAS = new Set([
  "additionalProperties",
  "unevaluatedProperties",
  "propertyNames",
  "items",
  "additionalItems",
  "unevaluatedItems",
  "contains",
  "not",
  "if",
  "then",
  "else",
  "contentSchema",
])

/** Keywords whose value is an array of subschemas. */
const SCHEMA_ARRAYS = new Set(["allOf", "anyOf", "oneOf", "prefixItems"])

/** Every `pattern` and `patternProperties` key in schema positions (including
 * targets of local `$ref`s), skipping data keywords (`const`, `enum`,
 * `default`, `examples`) and not confusing a property named `pattern` with
 * the keyword. Walks iteratively so deep schemas never overflow the stack, and
 * reconstructs JSON key paths lazily via a single O(N) parent index only when
 * a problem is reported. */
function patternsIn(root: Record<string, unknown>): { pattern: unknown; getPath: () => KeyPath }[] {
  const found: { pattern: unknown; getPath: () => KeyPath }[] = []
  const visited = new Set<unknown>()
  const refs: string[] = []
  let parents: Map<object, { parent: object; key: string | number }> | undefined

  const pathFor = (target: object, suffix: KeyPath): KeyPath => {
    if (!parents) parents = indexParents(root)
    const parts: (string | number)[] = []
    for (let link = parents.get(target); link; link = parents.get(link.parent)) {
      parts.push(link.key)
    }
    parts.reverse()
    return [...parts, ...suffix]
  }

  const visit = (start: unknown): void => {
    const queue: unknown[] = [start]
    for (let qi = 0; qi < queue.length; qi++) {
      const node = queue[qi]
      if (!isRecord(node) || visited.has(node)) continue
      visited.add(node)
      if (Object.hasOwn(node, "pattern") && node.pattern !== undefined) {
        found.push({ pattern: node.pattern, getPath: () => pathFor(node, ["pattern"]) })
      }
      if (isRecord(node.patternProperties)) {
        for (const [pattern, sub] of Object.entries(node.patternProperties)) {
          found.push({
            pattern,
            getPath: () => pathFor(node, ["patternProperties", pattern]),
          })
          queue.push(sub)
        }
      }
      for (const [key, item] of Object.entries(node)) {
        if (key === "$ref" && typeof item === "string") {
          refs.push(item)
        } else if (SCHEMA_MAPS.has(key) && isRecord(item)) {
          for (const sub of Object.values(item)) queue.push(sub)
        } else if (SCHEMA_ARRAYS.has(key) && Array.isArray(item)) {
          for (const sub of item) queue.push(sub)
        } else if (SUBSCHEMAS.has(key)) {
          if (key === "items" && Array.isArray(item)) {
            for (const sub of item) queue.push(sub)
          } else {
            queue.push(item)
          }
        }
      }
    }
  }
  visit(root)
  for (let i = 0; i < refs.length; i++) {
    const target = follow(root, refs[i] as string)
    if (target !== NOWHERE && isRecord(target) && !visited.has(target)) {
      visit(target)
    }
  }
  return found
}

/** Parent-link index for every object reachable in `root`, built once on demand
 * so path reconstruction for any deferred `$ref` target is linear overall. */
function indexParents(root: object): Map<object, { parent: object; key: string | number }> {
  const parents = new Map<object, { parent: object; key: string | number }>()
  const stack: object[] = [root]
  while (stack.length > 0) {
    const node = stack.pop() as object
    if (Array.isArray(node)) {
      for (let i = 0; i < node.length; i++) {
        const child = node[i]
        if (typeof child === "object" && child !== null && child !== root && !parents.has(child)) {
          parents.set(child, { parent: node, key: i })
          stack.push(child)
        }
      }
    } else {
      for (const [key, child] of Object.entries(node)) {
        if (typeof child === "object" && child !== null && child !== root && !parents.has(child)) {
          parents.set(child, { parent: node, key })
          stack.push(child)
        }
      }
    }
  }
  return parents
}

/** The JSON Schema drafts a schema's `$schema` can name; 2020-12 otherwise.
 * Draft 6 is checked as 7, which only adds to it: the validator ignores
 * keywords its draft doesn't have, and 2020-12 dropped some of draft 6's. */
const DRAFTS: readonly [RegExp, SchemaDraft][] = [
  [/draft-04/, "4"],
  [/draft-0[67]/, "7"],
  [/2019-09/, "2019-09"],
  [/2020-12/, "2020-12"],
]

/** Formats worth naming in a message, by what they look like. */
const FORMATS: Readonly<Record<string, string>> = {
  date: "a date like `2026-06-30`",
  "date-time": "a date and time like `2026-06-30T14:00:00Z`",
  email: "an email address",
  uri: "a URI",
  "uri-reference": "a URI or a relative path",
}

/** Each schema's validator, made once. */
const validators = new WeakMap<Record<string, unknown>, Validator>()

/** A validator for a type schema, by the draft its `$schema` names, running
 * `pattern` and `patternProperties` in linear time (never falling back to
 * native `RegExp`). */
export function schemaValidator(schema: Record<string, unknown>): Validator {
  const made = validators.get(schema)
  if (made) return made
  const declared = typeof schema.$schema === "string" ? schema.$schema : ""
  const draft = DRAFTS.find(([pattern]) => pattern.test(declared))?.[1] ?? "2020-12"
  const compiled = new Map<string, LinearRegExp>()
  let totalStates = 0
  let totalWork = 0
  // Memoize `(pattern, input)` results for the duration of a single `validate()`
  // call so repeating the same pattern (via `allOf` or `$ref`) runs it once,
  // while never retaining checked strings across calls.
  let memo = new Map<LinearRegExp, Map<string, boolean>>()
  const validator = new Validator(schema, {
    draft,
    shortCircuit: false,
    maxSteps: MAX_VALIDATION_STEPS,
    regExp(pattern) {
      if (typeof pattern !== "string") {
        throw new TypeError(`pattern must be a string (got ${describeType(pattern)})`)
      }
      let matcher = compiled.get(pattern)
      if (!matcher) {
        matcher = linearRegExp(pattern)
        if (totalStates + matcher.states > MAX_SCHEMA_STATES) {
          throw new UnsupportedPatternError(
            `the schema's patterns together expand to more than ${MAX_SCHEMA_STATES.toLocaleString("en-US")} states`,
          )
        }
        if (totalWork + matcher.work > MAX_SCHEMA_WORK) {
          throw new UnsupportedPatternError(
            `the schema's patterns together expand to more than ${MAX_SCHEMA_WORK.toLocaleString("en-US")} steps`,
          )
        }
        totalStates += matcher.states
        totalWork += matcher.work
        compiled.set(pattern, matcher)
      }
      const run = matcher
      return {
        test(input: string): boolean {
          let byInput = memo.get(run)
          if (!byInput) {
            byInput = new Map()
            memo.set(run, byInput)
          }
          let hit = byInput.get(input)
          if (hit === undefined) {
            hit = run.test(input)
            byInput.set(input, hit)
          }
          return hit
        },
      }
    },
  })
  const validate = validator.validate.bind(validator)
  validator.validate = (instance) => {
    memo = new Map()
    try {
      return validate(instance)
    } finally {
      memo = new Map()
    }
  }
  validators.set(schema, validator)
  return validator
}

/**
 * The findings for a concept's frontmatter against its type's schema
 * (`schema`, parsed, for the type `type`), as `okforest/type-schema`
 * reports them. OKF's own fields are left to the `okf/*` rules unless the
 * schema names them, so `additionalProperties: false` still lets a concept
 * carry its `title` or `verified`. The schema is taken as usable: the rule
 * reports a schema that isn't (no `title`, a `$ref` leading nowhere, an
 * invalid or unsupported `pattern`) against its file. When called directly
 * with a schema whose pattern is invalid or can't run in linear time, it
 * returns one finding, for the frontmatter as a whole.
 */
export function checkFrontmatter(
  schema: Record<string, unknown>,
  frontmatter: Record<string, unknown>,
  type: string,
  path = "its schema",
): FrontmatterFinding[] {
  const named = new Set(isRecord(schema.properties) ? Object.keys(schema.properties) : [])
  const instance = Object.fromEntries(
    Object.entries(frontmatter).filter(([key]) => !OKF_FIELDS.includes(key) || named.has(key)),
  )
  try {
    return findingsOf(schemaValidator(schema).validate(instance).errors, schema, frontmatter, type)
  } catch (cause) {
    return [
      {
        path: [],
        message: `${path} can't check this concept: ${(cause as Error).message.split("\n")[0]}`,
      },
    ]
  }
}

function findingsOf(
  units: readonly OutputUnit[],
  schema: Record<string, unknown>,
  frontmatter: Record<string, unknown>,
  type: string,
): FrontmatterFinding[] {
  const all = leaves(units)
  const shown = all.length > MAX_FINDINGS ? all.slice(0, MAX_FINDINGS) : all
  const enumLists = new Map<unknown, string>()
  const findings: FrontmatterFinding[] = shown.map((unit) => {
    const at = keyPath(unit.instanceLocation)
    // By its keys alone: a `$ref` in frontmatter is a key like any other.
    const value = at.reduce<unknown>(
      (held, key) => (held as Record<string | number, unknown> | undefined)?.[key],
      frontmatter,
    )
    const message = explain(unit, at, value, type, schema, enumLists)
    if (unit.keyword === "required") {
      return { path: [...at, propertyOf(unit.error)], message, missing: true }
    }
    return {
      path: unit.keyword === "additionalProperties" ? [...at, propertyOf(unit.error)] : at,
      message,
    }
  })
  if (all.length > MAX_FINDINGS) {
    findings.push({
      path: [],
      message: `Stopped after ${MAX_FINDINGS} findings (${(all.length - MAX_FINDINGS).toLocaleString("en-US")} more omitted).`,
    })
  }
  return findings
}

export const NOWHERE = Symbol("nowhere")

/** What each JSON Pointer in a schema's `$ref`s leads to, found once. One
 * still being followed leads nowhere: coming back to it is a cycle. */
const targets = new WeakMap<Record<string, unknown>, Map<string, unknown>>()

/** What each `$anchor` in a schema names: the first, where two are the same. */
const anchors = new WeakMap<Record<string, unknown>, Map<string, unknown>>()

/** What a `$ref` leads to in the schema: a JSON Pointer (`#/...`), or an
 * `$anchor` it declares (`#name`); {@link NOWHERE} for anything else. What it
 * finds is kept, so the schema mustn't change afterwards. */
export function follow(schema: Record<string, unknown>, ref: string): unknown {
  if (!ref.startsWith("#")) return NOWHERE
  if (ref !== "#" && !ref.startsWith("#/")) {
    const named = anchors.get(schema) ?? anchorsIn(schema)
    anchors.set(schema, named)
    return named.has(ref.slice(1)) ? named.get(ref.slice(1)) : NOWHERE
  }
  const found = targets.get(schema) ?? new Map<string, unknown>()
  targets.set(schema, found)
  if (!found.has(ref)) {
    found.set(ref, NOWHERE)
    try {
      found.set(ref, pointTo(schema, ref))
    } catch (cause) {
      found.delete(ref)
      throw cause
    }
  }
  return found.get(ref)
}

function anchorsIn(value: unknown, named = new Map<string, unknown>()): Map<string, unknown> {
  if (isRecord(value) && typeof value.$anchor === "string" && !named.has(value.$anchor)) {
    named.set(value.$anchor, value)
  }
  if (typeof value === "object" && value !== null) {
    for (const item of Object.values(value)) anchorsIn(item, named)
  }
  return named
}

/** The value a JSON Pointer names in the schema, following `$ref`s on the
 * way, as the validator's `keywordLocation` does
 * (`#/properties/owner/$ref/format`); or {@link NOWHERE}. */
function pointTo(schema: Record<string, unknown>, pointer: string): unknown {
  let value: unknown = schema
  for (const raw of pointer.replace(/^#\/?/, "").split("/")) {
    if (raw === "") continue
    const key = unescapeSegment(raw)
    if (Array.isArray(value) && /^\d+$/.test(key) && Number(key) < value.length)
      value = value[Number(key)]
    else if (isRecord(value) && Object.hasOwn(value, key)) value = value[key]
    else return NOWHERE
    if (key === "$ref" && typeof value === "string") value = follow(schema, value)
  }
  return value
}

/** Keywords the validator reports above the failures under them. */
const SUMMARIES: readonly string[] = [
  "properties",
  "patternProperties",
  "items",
  "prefixItems",
  "allOf",
  "$ref",
  "$dynamicRef",
  "dependentSchemas",
  "then",
  "else",
]

/**
 * The failures worth reporting: each one where it happened, without the
 * summaries the validator adds above them ("Property x does not match
 * schema"). A failed `anyOf` or `oneOf` is one failure, not one per choice.
 */
function leaves(units: readonly OutputUnit[]): OutputUnit[] {
  const choices = new Set(
    units
      .filter((u) => ["anyOf", "oneOf", "not"].includes(u.keyword))
      .map((u) => u.keywordLocation),
  )
  const underChoice = (location: string): boolean => {
    if (choices.size === 0) return false
    for (let i = location.indexOf("/"); i !== -1; i = location.indexOf("/", i + 1)) {
      if (choices.has(location.slice(0, i))) return true
    }
    return false
  }
  // By the keys themselves: a location escapes them, and an error doesn't.
  const at = (...path: KeyPath) => path.join("\0")
  const unknown = new Set(
    units
      .filter((u) => u.keyword === "additionalProperties")
      .map((u) => at(...keyPath(u.instanceLocation), propertyOf(u.error))),
  )
  return units.filter(
    (u) =>
      !SUMMARIES.includes(u.keyword) &&
      !underChoice(u.keywordLocation) &&
      !(u.keyword === "false" && unknown.has(at(...keyPath(u.instanceLocation)))),
  )
}

/** A message a person can act on, for the common failures; the validator's
 * own words for the rest. What the schema asked for is read from the schema,
 * where the failure points (`keywordLocation`). */
function explain(
  unit: OutputUnit,
  path: KeyPath,
  value: unknown,
  type: string,
  schema: Record<string, unknown>,
  enumLists: Map<unknown, string>,
): string {
  const field = path.length > 0 ? `\`${label(path)}\`` : "The frontmatter"
  const wanted = pointTo(schema, unit.keywordLocation)
  switch (unit.keyword) {
    case "required":
      return `Missing \`${label([...path, propertyOf(unit.error)])}\`, which the ${type} type requires.`
    case "additionalProperties":
      return `\`${label([...path, propertyOf(unit.error)])}\` isn't a field of the ${type} type.`
    case "false":
      return `${field} isn't allowed in the ${type} type.`
    case "enum": {
      let list = enumLists.get(wanted)
      if (list === undefined) {
        const items = [wanted].flat()
        list =
          items.length > MAX_ENUM_SHOWN
            ? `${items.slice(0, MAX_ENUM_SHOWN).map(show).join(", ")}, ... (${(items.length - MAX_ENUM_SHOWN).toLocaleString("en-US")} more)`
            : items.map(show).join(", ")
        enumLists.set(wanted, list)
      }
      return `${field} must be one of ${list} (got ${show(value)}).`
    }
    case "const":
      return `${field} must be ${show(wanted)} (got ${show(value)}).`
    case "type":
      return `${field} must be ${[wanted].flat().map(kind).join(" or ")} (got ${describeType(value)}).`
    case "format": {
      const format = String(wanted)
      return `${field} must be ${FORMATS[format] ?? `in the \`${format}\` format`} (got ${show(value)}).`
    }
    case "pattern":
      return `${field} must match the pattern ${show(wanted)} (got ${show(value)}).`
    case "anyOf":
    case "oneOf":
      return `${field} doesn't match any of the forms the ${type} type allows (got ${show(value)}).`
    default:
      return `${field}: ${unit.error}`
  }
}

/** A JSON Schema type as frontmatter readers say it: `a string`, `a list`. */
function kind(type: unknown): string {
  const name = type === "object" ? "mapping" : type === "array" ? "list" : String(type)
  return name === "null" ? "null" : `${/^[aeiou]/.test(name) ? "an" : "a"} ${name}`
}

/** The property a `required` or `additionalProperties` message names. */
function propertyOf(error: string): string {
  return /property "(.+?)"/i.exec(error)?.[1] ?? ""
}

/** A JSON Pointer's segment as the key it names. A lone surrogate, which YAML
 * can write (`"\uD800"`), arrives as three bytes that aren't valid UTF-8, and a
 * `$ref` can hold any `%`: neither may throw, which would stop the whole
 * validation. */
function unescapeSegment(segment: string): string {
  const text = segment.replace(/%ED%([AB][0-9A-F])%([89AB][0-9A-F])/gi, (_, high, low) =>
    String.fromCharCode(
      0xd000 | ((Number.parseInt(high, 16) & 0x3f) << 6) | (Number.parseInt(low, 16) & 0x3f),
    ),
  )
  let decoded = text
  try {
    decoded = decodeURIComponent(text)
  } catch {
    // Not percent-encoded: the key as it's written.
  }
  return decoded.replaceAll("~1", "/").replaceAll("~0", "~")
}

/** A JSON Pointer (`#/regions/1`) as a frontmatter key path. */
function keyPath(pointer: string): KeyPath {
  return pointer
    .replace(/^#\/?/, "")
    .split("/")
    .filter((segment) => segment !== "")
    .map(unescapeSegment)
    .map((segment) => (/^\d+$/.test(segment) ? Number(segment) : segment))
}

/** `regions[1]`, `owner.email`. */
function label(path: KeyPath): string {
  return path
    .map((segment, i) =>
      typeof segment === "number" ? `[${segment}]` : i === 0 ? segment : `.${segment}`,
    )
    .join("")
}
