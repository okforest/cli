import { type OutputUnit, type SchemaDraft, Validator } from "@cfworker/json-schema"
import { isRecord, type KeyPath, OKF_FIELDS, type TypeSchema } from "@okforest/okf"
import { describeType, show } from "./util.js"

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
 * when that first file has an unresolvable `$ref`), and every `$ref` resolving
 * within the schema.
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

/** A validator for a type schema, by the draft its `$schema` names. */
export function schemaValidator(schema: Record<string, unknown>): Validator {
  const made = validators.get(schema)
  if (made) return made
  const declared = typeof schema.$schema === "string" ? schema.$schema : ""
  const draft = DRAFTS.find(([pattern]) => pattern.test(declared))?.[1] ?? "2020-12"
  const validator = new Validator(schema, draft, false)
  validators.set(schema, validator)
  return validator
}

/**
 * The findings for a concept's frontmatter against its type's schema
 * (`schema`, parsed, for the type `type`), as `okforest/type-schema`
 * reports them. OKF's own fields are left to the `okf/*` rules unless the
 * schema names them, so `additionalProperties: false` still lets a concept
 * carry its `title` or `verified`. The schema is taken as usable: the rule
 * reports a schema that isn't (no `title`, a `$ref` leading nowhere) against
 * its file. One that fails on a value (a `pattern` that isn't a regular
 * expression, compiled when a string meets it) is one finding, for the
 * frontmatter as a whole.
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
  return leaves(units).map((unit) => {
    const at = keyPath(unit.instanceLocation)
    // By its keys alone: a `$ref` in frontmatter is a key like any other.
    const value = at.reduce<unknown>(
      (held, key) => (held as Record<string | number, unknown> | undefined)?.[key],
      frontmatter,
    )
    const message = explain(unit, at, value, type, schema)
    if (unit.keyword === "required") {
      return { path: [...at, propertyOf(unit.error)], message, missing: true }
    }
    return {
      path: unit.keyword === "additionalProperties" ? [...at, propertyOf(unit.error)] : at,
      message,
    }
  })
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
  const choices = units
    .filter((u) => ["anyOf", "oneOf", "not"].includes(u.keyword))
    .map((u) => `${u.keywordLocation}/`)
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
      !choices.some((prefix) => u.keywordLocation.startsWith(prefix)) &&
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
    case "enum":
      return `${field} must be one of ${[wanted].flat().map(show).join(", ")} (got ${show(value)}).`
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
