import { type OutputUnit, type SchemaDraft, Validator } from "@cfworker/json-schema"
import { isRecord, type KeyPath, OKF_FIELDS } from "@okforest/okf"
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

/** The JSON Schema drafts a schema's `$schema` can name; 2020-12 otherwise. */
const DRAFTS: readonly [RegExp, SchemaDraft][] = [
  [/draft-04/, "4"],
  [/draft-07/, "7"],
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
  let units: OutputUnit[]
  try {
    units = schemaValidator(schema).validate(instance).errors
  } catch (cause) {
    return [
      {
        path: [],
        message: `${path} can't check this concept: ${(cause as Error).message.split("\n")[0]}`,
      },
    ]
  }
  return leaves(units).map((unit) => {
    const at = keyPath(unit.instanceLocation)
    const message = explain(unit, at, pointTo(frontmatter, unit.instanceLocation), type, schema)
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

/** What a `$ref` leads to in the schema: a JSON Pointer (`#/...`), or an
 * `$anchor` it declares (`#name`); {@link NOWHERE} for anything else. */
export function follow(schema: Record<string, unknown>, ref: string): unknown {
  if (!ref.startsWith("#")) return NOWHERE
  if (ref === "#" || ref.startsWith("#/")) return pointTo(schema, ref)
  const anchored = (value: unknown): unknown => {
    if (Array.isArray(value))
      return value.map(anchored).find((found) => found !== NOWHERE) ?? NOWHERE
    if (!isRecord(value)) return NOWHERE
    if (value.$anchor === ref.slice(1)) return value
    return (
      Object.values(value)
        .map(anchored)
        .find((found) => found !== NOWHERE) ?? NOWHERE
    )
  }
  return anchored(schema)
}

/** The value a JSON Pointer names in the schema, following `$ref`s on the
 * way, as the validator's `keywordLocation` does
 * (`#/properties/owner/$ref/format`); or {@link NOWHERE}. */
function pointTo(schema: Record<string, unknown>, pointer: string): unknown {
  let value: unknown = schema
  for (const raw of pointer.replace(/^#\/?/, "").split("/")) {
    if (raw === "") continue
    const key = decodeURIComponent(raw).replaceAll("~1", "/").replaceAll("~0", "~")
    if (Array.isArray(value) && /^\d+$/.test(key) && Number(key) < value.length)
      value = value[Number(key)]
    else if (isRecord(value) && key in value) value = value[key]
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
  const unknown = new Set(
    units
      .filter((u) => u.keyword === "additionalProperties")
      .map((u) => `${u.instanceLocation}/${propertyOf(u.error)}`),
  )
  return units.filter(
    (u) =>
      !SUMMARIES.includes(u.keyword) &&
      !choices.some((prefix) => u.keywordLocation.startsWith(prefix)) &&
      !(u.keyword === "false" && unknown.has(u.instanceLocation)),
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

/** A JSON Pointer (`#/regions/1`) as a frontmatter key path. */
function keyPath(pointer: string): KeyPath {
  return pointer
    .replace(/^#\/?/, "")
    .split("/")
    .filter((segment) => segment !== "")
    .map((segment) => segment.replaceAll("~1", "/").replaceAll("~0", "~"))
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
