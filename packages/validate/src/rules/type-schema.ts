import { checkFrontmatter, type UsableSchema, usableSchemas } from "../frontmatter.js"
import type { CheckContext, Rule } from "../types.js"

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
function schemasOf(context: CheckContext): Promise<Map<string, UsableSchema>> {
  return context.once("okforest/type-schema", async () => {
    const { usable, problems } = usableSchemas(context.outline.types)
    for (const { file, message, line, column } of problems) {
      context.report({
        file,
        message,
        ...(line !== undefined && { line }),
        ...(column !== undefined && { column }),
      })
    }
    return usable
  })
}
