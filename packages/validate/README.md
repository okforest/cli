# @okforest/validate

Validate [Open Knowledge Format (OKF)](https://github.com/open-knowledge-format/open-knowledge-format)
trees, by the version each declares (0.2 or 0.3): spec conformance, field shapes, links, OKForest conventions, and
D2 and Mermaid diagram syntax. Findings are structured, with stable rule IDs,
severities, and file, line, and column locations. Deterministic: no model
calls and no network.

```ts
import { readTree } from "@okforest/okf/node"
import { validate } from "@okforest/validate"

const result = await validate(await readTree("./sales-okf"))
result.ok // no errors (warnings and info never fail)
for (const f of result.findings) {
  console.log(`${f.file}:${f.line ?? ""} ${f.severity} ${f.ruleId} ${f.message}`)
}
```

Options: `rules` (defaults to `defaultRules`, which is `okfRules` plus
`okforestRules`), `severity` (per-rule overrides, or `"off"`), and `now` (for
date checks). A tree's own settings can change rules too (`rules:` in
`.okforest/settings.yaml`), and your `severity` comes before them.
`result.adjusted` lists the rules the tree changed, and
`relaxedSummary(result.adjusted)` says in a few words how many it relaxed. A rule is `{ id, severity, description }` with
`checkFile(file, context)`, run for each concept, `index.md`, and `log.md`,
and `checkTree(context)`, run once on the tree's outline (its paths and
settings), so your own rules plug in alongside the built-in ones.

A tree too large to hold parsed at once is validated a file at a time, as
[`@okforest/okf`](https://www.npmjs.com/package/@okforest/okf)'s
`outlineTree` reads it, with the same findings as `validate`:

```ts
import { outlineTree } from "@okforest/okf"
import { treeChecker } from "@okforest/validate"

const outline = outlineTree(paths, settingsText)
const checker = treeChecker(outline)
for (const path of outline.markdown) await checker.check(outline.read(path, await textOf(path)))
const result = await checker.finish() // always call it: it disposes of diagram engines
```

Diagram checks load the optional peers `@d2lang/d2` and `mermaid` if they are
installed; otherwise diagram blocks are reported as not checked (`info`). To
load them from somewhere else (a bundle, a download), pass `diagrams` loaders.
Each runs at most once per validation, and only if the tree has diagrams of
that language; return the module, or `{ unavailable: "<reason>" }`:

```ts
await validate(tree, {
  diagrams: {
    d2: async () => (await fetchD2()) ?? { unavailable: "D2 could not be downloaded." },
  },
})
```

A concept's frontmatter can be checked against its type's JSON Schema
(`.okforest/types/<type>.schema.json`) before it's a file, as
`okforest/type-schema` checks it: a form editing a concept can show each
finding beside its field. `@okforest/validate/frontmatter` has only this,
without the other rules, so it stays small in a browser:

```ts
import { checkFrontmatter } from "@okforest/validate/frontmatter"

for (const f of checkFrontmatter(schema, { type: "Customer", segment: "wholesale" }, "Customer")) {
  console.log(f.path.join("."), f.message) // segment `segment` must be one of `retail`, `b2b` (got `wholesale`).
}
```

Each finding's `path` is the key it's about; `missing` marks a key the
frontmatter lacks. `usableSchemas(outline.types)` decides which of a tree's
type schemas can be used, by type, and returns any problems in the others, as
`okforest/type-schema` does.

`toReport(result, { tool, path })` wraps a result as the versioned JSON
document that `okforest validate --format json` prints (`schemaVersion: 1`),
so other tools can produce and consume the same format. Each finding in it
carries `docs`, the URL of its rule's page; `ruleUrl(ruleId)` gives the same
URL (`https://www.okforest.ai/docs/rules/<rule id>/`).

To fail a change only for what it brings, check the tree before and after it,
and mark what was there already. Use the change's settings, type schemas, and
templates for both, so that raising a rule doesn't make old findings new:

```ts
import { parseTree } from "@okforest/okf"
import { markExisting, validate } from "@okforest/validate"

const now = new Date()
const before = await validate(parseTree(filesBefore), { now })
const after = await validate(parseTree(filesAfter), { now })
const findings = markExisting(after.findings, before.findings, renamed) // path now → path before
const passes = !findings.some((f) => f.severity === "error" && !f.existing)
```

Findings match by file, rule, and message, never by line. In a report, one that
was there already has `existing: true`; its counts still cover every finding.

The full rule list is in the [OKForest CLI README](https://github.com/okforest/cli#rules).

Part of the [OKForest CLI](https://github.com/okforest/cli) · Apache-2.0 · © Preneur LLC
