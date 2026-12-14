import { isRecord, type KeyPath } from "@okforest/okf"
import { checkFrontmatter, follow, NOWHERE } from "../frontmatter.js"
import type { CheckContext, Rule } from "../types.js"
import { describeType, show } from "../util.js"

/** A schema the validator can use, for the type named by its title. */
interface Usable {
  path: string
  data: Record<string, unknown>
}

/** A type's schema in `.okforest/types/` says what its concepts' frontmatter
 * holds; a concept of that type must match it. */
export const typeSchema: Rule = {
  id: "okforest/type-schema",
  severity: "error",
  description:
    "Concepts match their type's JSON Schema in `.okforest/types/`, and each schema there is a usable JSON Schema for one type.",
  async checkFile(file, context) {
    if (file.kind !== "concept" || typeof file.type !== "string" || !file.frontmatter) return
    const usable = (await schemasOf(context)).get(file.type)
    if (!usable) return
    const typeLine = file.locate(["type"]) ?? { line: 1, column: 1 }
    for (const finding of checkFrontmatter(usable.data, file.frontmatter, file.type, usable.path)) {
      // An unknown field is reported where it's written; a missing one, at
      // the mapping that lacks it (the concept's `type` for the top level).
      const at = finding.missing ? finding.path.slice(0, -1) : finding.path
      const where = at.length > 0 ? file.locate(at) : undefined
      context.report({ file: file.path, ...(where ?? typeLine), message: finding.message })
    }
  },
  async checkTree(context) {
    await schemasOf(context)
  },
}

/**
 * The tree's usable type schemas by type, made once a run. Problems with a
 * schema file are reported here, against the file, and it's left out: a
 * concept is only checked against a schema that can check it.
 */
function schemasOf(context: CheckContext): Promise<Map<string, Usable>> {
  return context.once("okforest/type-schema", async () => {
    const usable = new Map<string, Usable>()
    const firstPath = new Map<string, string>()
    for (const schema of context.outline.types) {
      const problem = (path: KeyPath, message: string) =>
        context.report({
          file: schema.path,
          ...(schema.locate(path) ?? { line: 1, column: 1 }),
          message,
        })
      if (schema.error) {
        context.report({ file: schema.path, ...schema.error })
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
      const dangling = refsIn(data).find(({ ref }) => !resolves(data, ref))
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
    return usable
  })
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

/** Whether a `$ref` leads somewhere in the schema. */
function resolves(schema: Record<string, unknown>, ref: string): boolean {
  return follow(schema, ref) !== NOWHERE
}
