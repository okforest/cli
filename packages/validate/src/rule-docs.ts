/**
 * What each rule's documentation page shows beyond its one-sentence
 * description (https://www.okforest.ai/docs/rules/<rule id>/): a title
 * saying in a few words what it checks, why the rule exists, and an example
 * that breaks it, with what the validator reports and the fix.
 * test/rule-docs.test.ts runs every example, so a page can't show one that
 * has stopped being true.
 */
export interface RuleDocs {
  /** What the rule checks in a few words, without a period, for its page's
   * title beside its ID: `okf/broken-link: Links point at files that
   * exist`. At most RULE_TITLE_CHARS. */
  title: string
  /** Why the rule exists, as Markdown, linking the specification sections it
   * enforces. */
  why: string
  example: RuleExample
}

/** A small tree that breaks a rule, shown as one of its files. */
export interface RuleExample {
  /** The file shown, bundle-relative. */
  file: string
  /** The file's text, breaking the rule. */
  fails: string
  /** What the validator reports for it, one line per finding:
   * `<line>:<column> <message>`. */
  findings: readonly string[]
  /** The same file, fixed: the tree then has no findings at all. Absent for
   * a note with nothing to fix; its `why` says what to do instead. */
  fixed?: string
  /** Where the fixed file lives, when fixing it means renaming it. */
  fixedFile?: string
  /** The tree's other files, not shown (its index, a linked concept). */
  context?: Readonly<Record<string, string>>
  /** Diagram tools that aren't installed when it's checked. */
  without?: readonly ("d2" | "mermaid")[]
}

/** The longest a rule's title may be, so its page's title, after the rule's
 * ID, stays short enough for search results to show. */
export const RULE_TITLE_CHARS = 45

const SPEC = "https://github.com/open-knowledge-format/open-knowledge-format/blob/main/SPEC.md"
const SITE = "https://www.okforest.ai"

const CHURN_BODY =
  "Churn is the customers who cancel in a month, divided by the customers at its start."

/** The example concept, with extra frontmatter lines and a body. */
const churn = (extra = "", body = CHURN_BODY) => `---
type: Metric
title: Monthly churn
description: The share of customers who cancel in a month.
${extra}---

${body}
`

const rootIndex = (entries: string) => `---
okf_version: "0.3"
---

# Metrics

${entries}
`

const CHURN_ENTRY = "* [Monthly churn](churn.md) - The share of customers who cancel in a month."

/** A schema for the example concept's type. */
const METRIC_SCHEMA_JSON = `{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "title": "Metric",
  "description": "A number the business tracks.",
  "type": "object"
}
`

/** The root index of a tree on OKF 0.2, for the rules that apply only to it. */
const rootIndex02 = (entries: string) => rootIndex(entries).replace('"0.3"', '"0.2"')

/** A second concept, for rules that compare concepts, with extra
 * frontmatter lines. */
const retention = (type = "Metric", extra = "") => `---
type: ${type}
title: Net revenue retention
description: Revenue kept from last year's customers, with expansion.
${extra}---

Net revenue retention is this year's revenue from last year's customers, divided by theirs last year.
`

const BOTH_ENTRIES = `${CHURN_ENTRY}
* [Net revenue retention](retention.md) - Revenue kept from last year's customers, with expansion.`

/** The rules documented so far, by ID. */
export const ruleDocs: Readonly<Record<string, RuleDocs>> = {
  "okf/type": {
    title: "Every concept has a type",
    why: `OKF requires one key in every concept's frontmatter: \`type\`, a short string naming the kind of concept, such as \`Metric\` or \`Playbook\`. Consumers use it to route, filter, and present concepts ([§4.1](${SPEC}#41-frontmatter)). Types aren't registered anywhere: pick one that describes the concept, and use it consistently. Under OKF 0.2, every markdown file other than \`index.md\` and \`log.md\` is a concept, so one without a \`type\` is an error. Under OKF 0.3, a file without one isn't a concept at all, and [\`okf/not-a-concept\`](${SITE}/docs/rules/okf/not-a-concept/) says so instead.`,
    example: {
      file: "churn.md",
      fails: `---
title: Monthly churn
description: The share of customers who cancel in a month.
---

Churn is the customers who cancel in a month, divided by the customers at its start.
`,
      findings: ["1:1 Missing `type`, the one required key."],
      fixed: `---
type: Metric
title: Monthly churn
description: The share of customers who cancel in a month.
---

Churn is the customers who cancel in a month, divided by the customers at its start.
`,
      context: { "index.md": rootIndex02(CHURN_ENTRY) },
    },
  },

  "okf/not-a-concept": {
    title: "Files without a type aren't concepts",
    why: `OKF 0.3 says which markdown files are concepts: those whose frontmatter has a non-empty \`type\` ([§3.2](${SPEC}#32-concepts-assets-and-other-files)). A file without frontmatter, or without a \`type\`, isn't one: consumers skip it, so it isn't listed, searched, or served to AI assistants. That lets a bundle hold a \`README.md\` or \`CONTRIBUTING.md\`, but a page meant as knowledge that's missing its \`type\` disappears quietly, which is why validators say so. Give it a \`type\`, or, if it isn't knowledge, add it to [\`ignore:\`](${SITE}/docs/settings/#files-that-are-not-concepts) in \`.okforest/settings.yaml\` to say so. Under OKF 0.2, where every markdown file is a concept, [\`okf/type\`](${SITE}/docs/rules/okf/type/) and [\`okf/frontmatter\`](${SITE}/docs/rules/okf/frontmatter/) report these as errors instead.`,
    example: {
      file: "churn.md",
      fails: `---
title: Monthly churn
description: The share of customers who cancel in a month.
---

${CHURN_BODY}
`,
      findings: [
        "1:1 Not a concept: its frontmatter has no `type`, so OKF skips it. If it's knowledge, give it a `type`; if it isn't, add it to `ignore:` in .okforest/settings.yaml.",
      ],
      fixed: churn(),
      context: { "index.md": rootIndex(CHURN_ENTRY) },
    },
  },

  "okf/title": {
    title: "Concepts have a title",
    why: `A \`title\` is recommended, not required. Without one, consumers make a name from the file name ([§4.1](${SPEC}#41-frontmatter)), so \`churn.md\` appears as "churn" in lists, search results, and AI assistants' citations. A title is how people and agents recognize a concept.`,
    example: {
      file: "churn.md",
      fails: `---
type: Metric
description: The share of customers who cancel in a month.
---

Churn is the customers who cancel in a month, divided by the customers at its start.
`,
      findings: ["1:1 No `title`: consumers will fall back to the file name."],
      fixed: `---
type: Metric
title: Monthly churn
description: The share of customers who cancel in a month.
---

Churn is the customers who cancel in a month, divided by the customers at its start.
`,
      context: { "index.md": rootIndex(CHURN_ENTRY) },
    },
  },

  "okf/broken-link": {
    title: "Links point at files that exist",
    why: `Concepts link to each other with ordinary markdown links, relative to the linking file's folder, like \`./other.md\`, or from the tree's root, like \`/tables/customers.md\` ([§6.1](${SPEC}#61-links-between-concepts)). Each survives a different move: a relative link survives renaming or moving a folder that holds both pages, and a link from the root survives moving the page that has it. In a tree kept in a folder of its repository (\`okf/\`, as the templates have it), only relative links work on GitHub, which reads \`/\` from the repository's root. Path fields such as \`resource\` and \`superseded_by\` are checked too: those written \`/…\`, \`./…\`, or \`../…\`, and under OKF 0.3 a bare one, which resolves from the concept's folder ([§6.2](${SPEC}#62-path-fields)), so a path 0.2's examples wrote from the tree's root needs its leading \`/\`. A source's \`resource\` may describe a scope instead of giving a path ([§5.1](${SPEC}#51-provenance-sources)), so a bare one is reported only when it names a file from the tree's root. OKF says a broken link isn't malformed, since it may point at knowledge not written yet, and consumers must not reject a bundle for one ([§11](${SPEC}#11-conformance)). So this is a warning: it finds links to files that don't exist, and links that climb out of the tree. When some are on purpose, such as links to source code beside the tree, list them as globs under this rule's \`allow\` in the tree's [settings](${SITE}/docs/settings/#rules), and the rest are still reported.`,
    example: {
      file: "churn.md",
      fails: `---
type: Metric
title: Monthly churn
description: The share of customers who cancel in a month.
---

Churn counts the cancellations in the [customer table](/tables/customer.md).
`,
      findings: [
        "7:39 `/tables/customer.md` does not exist in this tree (looked for `tables/customer.md`).",
      ],
      fixed: `---
type: Metric
title: Monthly churn
description: The share of customers who cancel in a month.
---

Churn counts the cancellations in the [customer table](/tables/customers.md).
`,
      context: {
        "index.md": rootIndex(
          `${CHURN_ENTRY}\n* [Customers](tables/customers.md) - One row per customer.`,
        ),
        "tables/customers.md": `---
type: Table
title: Customers
description: One row per customer.
---

One row per customer, with the date they joined and the date they cancelled.
`,
      },
    },
  },

  "okf/index-entries": {
    title: "How index.md lists its directory",
    why: `An \`index.md\` lists what its directory holds, so a person or agent can see what's there before opening anything ([§8](${SPEC}#8-index-files)). Each entry is a list item that starts with a link, followed by a short description, usually the linked concept's own \`description\`: \`* [Title](path) - description\`. Entries in that shape are what consumers and index generators can read. An index that lists nothing is reported only when its directory holds something to list, so a new, empty tree passes. A page listed twice in one list is reported too, as an edit that adds an entry some tool also wrote leaves it; under two headings, in two lists, it can be meant, and isn't.`,
    example: {
      file: "index.md",
      fails: rootIndex("* Monthly churn: the share of customers who cancel in a month (churn.md)"),
      findings: ["7:1 Index entries should start with a link: `* [Title](path) - description`."],
      fixed: rootIndex(CHURN_ENTRY),
      context: {
        "churn.md": `---
type: Metric
title: Monthly churn
description: The share of customers who cancel in a month.
---

Churn is the customers who cancel in a month, divided by the customers at its start.
`,
      },
    },
  },

  "okf/index-scope": {
    title: "index.md lists only its own directory",
    why: `An \`index.md\` enumerates its own directory's contents ([§8](${SPEC}#8-index-files)), so a person or agent reading \`sales/index.md\` expects what's in \`sales/\`. An entry may point into a subdirectory, as a root index often lists a few key pages deeper down, but not outside the directory: a page elsewhere belongs in its own directory's index, and a "see also" belongs in a concept, as a link. An entry left outside is often what moving a page leaves behind.`,
    example: {
      file: "sales/index.md",
      fails: `# Sales

* [Playbook](playbook.md) - How we sell.
* [Plans](../pricing/plans.md) - What we charge.
`,
      findings: [
        "4:3 Index entries list this directory's contents (OKF §8): `../pricing/plans.md` is outside it. Link to it from a concept instead.",
      ],
      fixed: `# Sales

* [Playbook](playbook.md) - How we sell.
`,
      context: {
        "index.md": rootIndex(
          "* [Sales](sales/index.md) - What the sales team knows.\n* [Pricing](pricing/index.md) - What we charge.",
        ),
        "pricing/index.md": "# Pricing\n\n* [Plans](plans.md) - What we charge.\n",
        "sales/playbook.md": `---
type: Playbook
title: Sales playbook
description: How we sell.
---

How we sell, step by step. Quote prices from [Plans](../pricing/plans.md).
`,
        "pricing/plans.md": `---
type: Policy
title: Plans
description: What we charge.
---

What we charge, plan by plan.
`,
      },
    },
  },

  "okf/verified": {
    title: "How to record who verified a concept",
    why: `\`verified\` records who confirmed a concept against its sources, and when, so readers can tell checked knowledge from unchecked ([§5.2](${SPEC}#52-trust-generated-and-verified)). Each verification is a mapping with \`by\`, an actor such as \`human:jane@acme.example\`, and \`at\`, an ISO 8601 datetime; several verifications are a list of them. A malformed \`verified\` can't be trusted, so it is an error.`,
    example: {
      file: "churn.md",
      fails: `---
type: Metric
title: Monthly churn
description: The share of customers who cancel in a month.
verified: Jane checked this on September 1
---

Churn is the customers who cancel in a month, divided by the customers at its start.
`,
      findings: ["5:1 `verified` must be a `{ by, at }` mapping or a list of them."],
      fixed: `---
type: Metric
title: Monthly churn
description: The share of customers who cancel in a month.
verified: { by: human:jane@acme.example, at: 2026-09-01T00:00:00Z }
---

Churn is the customers who cancel in a month, divided by the customers at its start.
`,
      context: { "index.md": rootIndex(CHURN_ENTRY) },
    },
  },

  "okf/frontmatter": {
    title: "Frontmatter is valid YAML",
    why: `Every concept is a markdown file that starts with YAML frontmatter between two \`---\` lines, followed by its markdown body ([§4](${SPEC}#4-concept-documents)). Frontmatter must parse as YAML wherever it's written ([§11](${SPEC}#11-conformance)): it's where the concept's \`type\`, title, and trust signals live. Under OKF 0.2, every file other than \`index.md\` and \`log.md\` is a concept, so one without frontmatter is an error, unless it's left out with [\`ignore:\`](${SITE}/docs/settings/#files-that-are-not-concepts) in \`.okforest/settings.yaml\`, as a README is. Under OKF 0.3, a file without frontmatter isn't a concept, and [\`okf/not-a-concept\`](${SITE}/docs/rules/okf/not-a-concept/) says so instead.`,
    example: {
      file: "churn.md",
      fails: `# Monthly churn

${CHURN_BODY}
`,
      findings: [
        "1:1 No frontmatter: a concept must start with a `---` YAML block declaring at least `type`. If this is not a concept, add it to `ignore:` in .okforest/settings.yaml.",
      ],
      fixed: churn(),
      context: { "index.md": rootIndex02(CHURN_ENTRY) },
    },
  },

  "okf/index-frontmatter": {
    title: "What frontmatter index.md may carry",
    why: `An \`index.md\` is a list of what its directory holds, not a concept, so it carries no frontmatter ([§8](${SPEC}#8-index-files)). The exception is the bundle-root \`index.md\`, which declares the OKF version the bundle targets ([§12](${SPEC}#12-versioning)). Under OKF 0.2 that's all it may hold. From [OKF 0.3](${SPEC}#81-bundle-metadata), it may also give the bundle's \`title\`, a \`description\` of what it covers, its \`license\`, and extension keys. A root \`index.md\` that declares 0.2, or no version, keeps 0.2's rule, so a tree moves to 0.3 when it says so.`,
    example: {
      file: "index.md",
      fails: `---
okf_version: "0.2"
title: Metrics
---

# Metrics

${CHURN_ENTRY}
`,
      findings: [
        '3:1 Under OKF 0.2, the root index.md frontmatter may only declare `okf_version`; remove `title`, or declare `okf_version: "0.3"`.',
      ],
      fixed: rootIndex(CHURN_ENTRY),
      context: { "churn.md": churn() },
    },
  },

  "okf/log-date": {
    title: "log.md dates are YYYY-MM-DD headings",
    why: `A \`log.md\` records the history of changes to its directory, as entries grouped under a heading for each date, newest first. The date headings must be ISO 8601 \`YYYY-MM-DD\` dates ([§9](${SPEC}#9-log-files)), so people and tools can read, sort, and compare them the same way everywhere.`,
    example: {
      file: "log.md",
      fails: `# Change log

## May 22, 2026

* **Creation**: Defined [Monthly churn](/churn.md).
`,
      findings: [
        "3:1 Log date headings must be ISO 8601 dates such as `## 2026-05-22` (got `May 22, 2026`).",
      ],
      fixed: `# Change log

## 2026-05-22

* **Creation**: Defined [Monthly churn](/churn.md).
`,
      context: { "index.md": rootIndex(CHURN_ENTRY), "churn.md": churn() },
    },
  },

  "okf/log-order": {
    title: "log.md lists dates newest first",
    why: `A \`log.md\` lists its dates newest first, each date once, with all of that day's entries under it ([§9](${SPEC}#9-log-files)): the latest change is the first thing a reader or agent sees.`,
    example: {
      file: "log.md",
      fails: `# Change log

## 2026-05-22

* **Creation**: Defined [Monthly churn](/churn.md).

## 2026-06-10

* **Update**: Churn now excludes free trials.
`,
      findings: ["7:1 2026-06-10 comes after 2026-05-22; list dates newest first."],
      fixed: `# Change log

## 2026-06-10

* **Update**: Churn now excludes free trials.

## 2026-05-22

* **Creation**: Defined [Monthly churn](/churn.md).
`,
      context: { "index.md": rootIndex(CHURN_ENTRY), "churn.md": churn() },
    },
  },

  "okf/okf-version": {
    title: "The bundle declares its OKF version",
    why: `A bundle may declare the OKF version it targets, with \`okf_version: "0.3"\` in the frontmatter of its root \`index.md\` ([§8.1](${SPEC}#81-bundle-metadata), [§12](${SPEC}#12-versioning)). It's optional, so this is only a note, but it tells consumers which version's rules the bundle was written to: one that declares none is read as OKF 0.2. Quote it, so YAML reads \`0.3\` as text, not a number. Whether the version is the current one is [\`okforest/okf-version-current\`](${SITE}/docs/rules/okforest/okf-version-current/)'s to say.`,
    example: {
      file: "index.md",
      fails: `# Metrics

${CHURN_ENTRY}
`,
      findings: [
        '1:1 Declare the OKF version this bundle targets: frontmatter `okf_version: "0.3"`. Until it does, it\'s read as OKF 0.2.',
      ],
      fixed: rootIndex(CHURN_ENTRY),
      context: { "churn.md": churn() },
    },
  },

  "okf/log-frontmatter": {
    title: "log.md has no frontmatter",
    why: `A \`log.md\` is the history of changes in its directory: dates, newest first, each with its entries ([§9](${SPEC}#9-log-files)). OKF 0.3 says it has no frontmatter, as an \`index.md\` in a folder has none: what it records is in its body.`,
    example: {
      file: "log.md",
      fails: `---
title: History
---

# Log

## 2026-10-01

* **Creation:** Added [Monthly churn](churn.md).
`,
      findings: ["1:1 log.md has no frontmatter under OKF 0.3: remove this block."],
      fixed: `# Log

## 2026-10-01

* **Creation:** Added [Monthly churn](churn.md).
`,
      context: { "index.md": rootIndex(CHURN_ENTRY), "churn.md": churn() },
    },
  },

  "okf/generated": {
    title: "How to record who generated a concept",
    why: `\`generated\` records how a concept's current content was produced: \`by\`, the actor that wrote it (required), and \`at\`, when it last changed meaningfully ([§5.2](${SPEC}#52-trust-generated-and-verified)). It lets readers tell knowledge an AI drafted from knowledge a person wrote, and a recent edit from an old one, so it must be a mapping, not prose.`,
    example: {
      file: "churn.md",
      fails: churn("generated: Drafted by our metrics agent in June\n"),
      findings: [
        "5:1 `generated` must be a mapping: `generated: { by: <actor>, at: <datetime> }`.",
      ],
      fixed: churn("generated: { by: acme-metrics-agent/1.4, at: 2026-06-20T22:53:05Z }\n"),
      context: { "index.md": rootIndex(CHURN_ENTRY) },
    },
  },

  "okf/sources": {
    title: "How to list a concept's sources",
    why: `\`sources\` records the materials a concept was derived from ([§5.1](${SPEC}#51-provenance-sources)). Each entry is a mapping with a \`resource\` (a URL, a path in the bundle, or a description of a scope, such as all the queries in a project) and, when the body cites it, an \`id\` that footnotes use. Optional signals (\`author\`, \`usage_count\`, \`last_modified\`) let readers judge how far to trust a source.`,
    example: {
      file: "churn.md",
      fails: churn(`sources:
  - title: Billing system cancellations export
`),
      findings: ["6:5 A source needs `resource`: a URL, a bundle path, or a scope descriptor."],
      fixed: churn(`sources:
  - id: billing
    resource: https://billing.acme.example/exports/cancellations
    title: Billing system cancellations export
`),
      context: { "index.md": rootIndex(CHURN_ENTRY) },
    },
  },

  "okf/status": {
    title: "Draft, stable, or deprecated",
    why: `\`status\` says where a concept is in its life: \`draft\` (not reviewed yet, possibly incomplete), \`stable\` (ready to use, and the default), or \`deprecated\` (kept for links and history, no longer current) ([§5.4](${SPEC}#54-lifecycle-status-and-superseded_by)). Consumers act on these three values, such as warning that an answer rests on a draft. OKF 0.3 says a value it doesn't define isn't \`stable\`: a consumer keeps it, but leaves the concept out of current knowledge. \`superseded_by\` names the concept that replaces a deprecated one, and means nothing without \`status: deprecated\`.`,
    example: {
      file: "churn.md",
      fails: churn("status: published\n"),
      findings: [
        "5:1 `status` must be `draft`, `stable`, or `deprecated`; got `published`, which isn't `stable`, so it's left out of current knowledge.",
      ],
      fixed: churn("status: stable\n"),
      context: { "index.md": rootIndex(CHURN_ENTRY) },
    },
  },

  "okf/draft-verified": {
    title: "A draft can't be verified yet",
    why: `\`status: draft\` says a concept is not reviewed yet ([§5.4](${SPEC}#54-lifecycle-status-and-superseded_by)), and a verification says someone confirmed it as it stands ([§5.2](${SPEC}#52-trust-generated-and-verified)). Both at once leave readers, and the assistants answering from the concept, unsure whether to rely on it: it shows as a draft and as reviewed. Only current verifications count, those on or after \`generated.at\` ([§5.3](${SPEC}#53-trust-tiers)), so one from before the content last changed is history, and doesn't trip this. If the review approved the content, mark it \`stable\`; if it isn't ready, it shouldn't be verified yet.`,
    example: {
      file: "churn.md",
      fails: churn(
        "status: draft\ngenerated: { by: human:ana@acme.example, at: 2026-10-01T09:00:00Z }\nverified: { by: human:jane@acme.example, at: 2026-10-15T09:00:00Z }\n",
      ),
      findings: [
        "5:1 This draft is verified as it stands (by human:jane@acme.example, 2026-10-15T09:00:00Z), but `draft` means not reviewed yet: if the review approved it, mark it `stable`; if it isn't ready, it shouldn't be verified yet.",
      ],
      fixed: churn(
        "status: stable\ngenerated: { by: human:ana@acme.example, at: 2026-10-01T09:00:00Z }\nverified: { by: human:jane@acme.example, at: 2026-10-15T09:00:00Z }\n",
      ),
      context: { "index.md": rootIndex(CHURN_ENTRY) },
    },
  },

  "okf/datetime": {
    title: "Timestamps carry a UTC offset",
    why: `OKF's timestamps (\`generated.at\`, \`verified.at\`, \`stale_after\`, and the sources' \`last_modified\` and \`usage_window\`) are ISO 8601 date-times with an explicit UTC offset, such as \`2026-06-30T14:00:00Z\`, or dates, such as \`2026-06-30\`, which mean the start of that day in UTC ([§5](${SPEC}#5-provenance-trust-and-lifecycle)). OKF 0.3 wants a date-time written in full, as RFC 3339 has it: with its seconds, and a colon in an offset such as \`+01:00\`. Either way an instant means the same everywhere, and whether a concept is stale is a plain comparison ([§5.5](${SPEC}#55-lifecycle-stale_after)). A time with no offset depends on where it's read.`,
    example: {
      file: "churn.md",
      fails: churn("stale_after: 2026-12-31T00:00:00\n"),
      findings: [
        "5:1 `stale_after` must be an ISO 8601 date-time with an explicit UTC offset, such as `2026-12-31T00:00:00Z`, or a date, `2026-12-31` (got `2026-12-31T00:00:00`).",
      ],
      fixed: churn("stale_after: 2026-12-31T00:00:00Z\n"),
      context: { "index.md": rootIndex(CHURN_ENTRY) },
    },
  },

  "okf/attested-computation": {
    title: "What an Attested Computation needs",
    why: `An Attested Computation carries a sanctioned way to compute a value, so a consumer can confirm an agent ran it rather than improvising its own ([§10](${SPEC}#10-attested-computations)). Its contract is in the frontmatter ([§10.2](${SPEC}#102-contract-fields)): \`runtime\` (required: it defines what \`parameters\` mean), the \`parameters\` an agent may fill (\`{ name, type, required }\`), an \`executor\` that runs the computation and returns a receipt, and an \`attester\` that checks the receipt. The computation itself is a code block under \`# Computation\`, or a file named by \`computation\`.`,
    example: {
      file: "revenue.md",
      fails: `---
type: Attested Computation
title: Revenue for a fiscal year
description: Recognized revenue for a fiscal year, per Finance's definition.
parameters:
  - { name: year, type: integer, required: true }
executor:
  resource: /references/run-on-bigquery.md
  receipt: [job_id, executed_sql, result]
attester:
  resource: /references/sql_equality.py
---

# Computation

\`\`\`sql
SELECT SUM(amount) AS revenue FROM finance.recognized_revenue WHERE fiscal_year = @year
\`\`\`
`,
      findings: ["2:1 An Attested Computation needs `runtime`, e.g. `runtime: bigquery`."],
      fixed: `---
type: Attested Computation
title: Revenue for a fiscal year
description: Recognized revenue for a fiscal year, per Finance's definition.
runtime: bigquery
parameters:
  - { name: year, type: integer, required: true }
executor:
  resource: /references/run-on-bigquery.md
  receipt: [job_id, executed_sql, result]
attester:
  resource: /references/sql_equality.py
---

# Computation

\`\`\`sql
SELECT SUM(amount) AS revenue FROM finance.recognized_revenue WHERE fiscal_year = @year
\`\`\`
`,
      context: {
        "index.md": `---
okf_version: "0.2"
---

# Computations

* [Revenue for a fiscal year](revenue.md) - Recognized revenue for a fiscal year, per Finance's definition.
`,
        "references/run-on-bigquery.md": `---
type: Skill
title: Run on BigQuery
description: How to run a computation on BigQuery and return a receipt.
---

Run the query as a BigQuery job, and return its job ID, the SQL it ran, and its result.
`,
        "references/sql_equality.py":
          "def attest(receipt, computation):\n    return receipt['executed_sql'] == computation\n",
      },
    },
  },

  "okf/description": {
    title: "Concepts have a one-line description",
    why: `A one-sentence \`description\` is recommended ([§4.1](${SPEC}#41-frontmatter)): index entries, search snippets, and previews use it, and it's what an AI assistant sees first when deciding whether a concept answers a question.`,
    example: {
      file: "churn.md",
      fails: `---
type: Metric
title: Monthly churn
---

${CHURN_BODY}
`,
      findings: ["1:1 No `description`: index entries, search snippets, and previews use it."],
      fixed: churn(),
      context: { "index.md": rootIndex(CHURN_ENTRY) },
    },
  },

  "okf/field-types": {
    title: "Title, description, tags are strings",
    why: `The recommended keys have expected shapes ([§4.1](${SPEC}#41-frontmatter)): \`title\`, \`description\`, and \`resource\` are strings, and \`tags\` is a list of short strings. Consumers filter and display by them, so a single tag written as plain text, or a number where a title belongs, is read wrongly or not at all.`,
    example: {
      file: "churn.md",
      fails: churn("tags: billing\n"),
      findings: ["5:1 `tags` should be a list, e.g. `tags: [billing]`."],
      fixed: churn("tags: [billing, retention]\n"),
      context: { "index.md": rootIndex(CHURN_ENTRY) },
    },
  },

  "okf/extension-key": {
    title: "Custom frontmatter keys start with x-",
    why: `OKF lets a bundle add any frontmatter keys it likes ([§4.1](${SPEC}#41-frontmatter)), and consumers keep the ones they don't know. OKF 0.3 also promises never to define a key that starts with \`x-\`, so a key named that way, such as \`x-owner\`, can't collide with one a later OKF version defines and gives another meaning, as \`superseded_by\` was added in 0.3. The spec also suggests a producer's name after the \`x-\` (\`x-<producer>-<name>\`), which keeps apart the keys of tools that write to the same files. This rule doesn't ask for one: a bundle's own fields belong to its knowledge, not to a tool, and a company's name in every key would have to change with a rebrand or a merger. A type's own fields, in its [schema](${SITE}/docs/types/), are extension keys too. Under OKF 0.2, which didn't ask, nothing is reported.`,
    example: {
      file: "churn.md",
      fails: churn("owner: /people/roles/cfo\n"),
      findings: [
        "5:1 `owner` isn't a key OKF defines: start your own keys with `x-`, such as `x-owner`, so a later OKF version can't give `owner` another meaning.",
      ],
      fixed: churn("x-owner: /people/roles/cfo\n"),
      context: { "index.md": rootIndex(CHURN_ENTRY) },
    },
  },

  "okf/actor": {
    title: "How to name a person, team, or tool",
    why: `The fields that record who did something (\`generated.by\`, \`verified[].by\`, and a source's \`author\`) use one actor convention ([§7](${SPEC}#7-actor-convention)): \`human:<id>\` for a person, \`team:<id>\` for a group of people, \`process:<id>\` for an automated process, and \`<producer>/<version>\` for an agent or tool. Other \`<scheme>:<id>\` actors are allowed, and count as non-human. Trust tiers key off the \`human:\` prefix ([§5.3](${SPEC}#53-trust-tiers)), so a person's confirmation counts as human-reviewed only when it's written that way.`,
    example: {
      file: "churn.md",
      fails: churn("verified: { by: Jane Smith, at: 2026-09-01T00:00:00Z }\n"),
      findings: [
        "5:13 `Jane Smith` is not an actor: use `human:<id>` for a person, `team:<id>` for a group, `process:<id>` for an automated process, or `<producer>/<version>` for an agent or tool.",
      ],
      fixed: churn("verified: { by: human:jane@acme.example, at: 2026-09-01T00:00:00Z }\n"),
      context: { "index.md": rootIndex(CHURN_ENTRY) },
    },
  },

  "okf/footnote-source": {
    title: "Footnotes cite a concept's sources",
    why: `To say where a specific claim comes from, a concept cites a source with a markdown footnote whose label is that source's \`id\` ([§5.1](${SPEC}#51-provenance-sources), per-claim attribution). The label is the key into \`sources\`, not a position in the list, so the citation survives agents reordering the list. A footnote whose label matches no \`id\` cites nothing.`,
    example: {
      file: "churn.md",
      fails: churn(
        `sources:
  - id: billing
    resource: https://billing.acme.example/exports/cancellations
`,
        `Churn counts the cancellations in the billing system's export.[^export]

[^export]: Billing system cancellations export`,
      ),
      findings: ["10:63 Footnote [^export] matches no `sources` id (`billing`)."],
      fixed: churn(
        `sources:
  - id: billing
    resource: https://billing.acme.example/exports/cancellations
`,
        `Churn counts the cancellations in the billing system's export.[^billing]

[^billing]: Billing system cancellations export`,
      ),
      context: { "index.md": rootIndex(CHURN_ENTRY) },
    },
  },

  "okf/legacy-v01": {
    title: "OKF 0.1 conventions to update",
    why: `OKF v0.2 replaced two v0.1 conventions ([Appendix B.1](${SPEC}#b1-breaking-changes)): \`timestamp\` became \`generated: { by, at }\`, and a body \`# Citations\` list became \`sources\` in the frontmatter, cited with footnotes. Consumers may still read the old forms, so this is only a note: a sign the concept predates v0.2.`,
    example: {
      file: "churn.md",
      fails: churn("timestamp: 2026-06-01T00:00:00Z\n"),
      findings: [
        "5:1 `timestamp` is OKF v0.1: record the last change as `generated: { by, at }` instead.",
      ],
      fixed: churn("generated: { by: human:jane@acme.example, at: 2026-06-01T00:00:00Z }\n"),
      context: { "index.md": rootIndex(CHURN_ENTRY) },
    },
  },

  "okforest/okf-version-current": {
    title: "The tree is on the current OKF version",
    why: `A bundle's root \`index.md\` declares the OKF version it was written to ([§12](${SPEC}#12-versioning)), and OKForest checks it by that version's rules, so a tree moves to a new version when it says so, not when a tool updates. OKF doesn't ask a bundle to move, which is why this is an OKForest convention: a tree on an older version is told the current one, \`0.3\`, to move when it's ready. Declare the new version, then fix what's reported: [Upgrade a tree to OKF 0.3](${SITE}/docs/guides/upgrade-to-okf-0-3/) goes through it, and OKF lists [what changed](${SPEC}#13-changes-from-v02). A tree that declares a version newer than this validator knows is checked by the newest rules it does know, so update \`okforest\`, or the [GitHub Action](${SITE}/docs/github-action/).`,
    example: {
      file: "index.md",
      fails: rootIndex02(CHURN_ENTRY),
      findings: [
        "2:1 This tree declares OKF 0.2; 0.3 is current. Move when you're ready: declare `okf_version: \"0.3\"` and fix what's then reported (how: https://www.okforest.ai/docs/guides/upgrade-to-okf-0-3/).",
      ],
      fixed: rootIndex(CHURN_ENTRY),
      context: { "churn.md": churn() },
    },
  },

  "okforest/settings": {
    title: "A tree's settings.yaml is well formed",
    why: `\`.okforest/settings.yaml\` holds a tree's settings for OKForest: a \`name\` and \`description\`, which OKForest shows for the tree, \`ignore\` globs for markdown files that aren't concepts, and \`rules\`, which changes a rule's severity or turns it off. What OKF requires is always an error, and this rule and \`okforest/settings-keys\` are always on. The file and every setting in it are optional, but what's there must be well formed. Each setting, and the glob syntax, are in [Settings](${SITE}/docs/settings/).`,
    example: {
      file: ".okforest/settings.yaml",
      fails: `name: 42
description: What Acme's teams know about customers, billing, and retention.
`,
      findings: ["1:1 `name` must be text (got a number)."],
      fixed: `name: Acme knowledge
description: What Acme's teams know about customers, billing, and retention.
`,
      context: { "index.md": rootIndex(CHURN_ENTRY), "churn.md": churn() },
    },
  },

  "okforest/settings-keys": {
    title: "Unknown keys in settings.yaml",
    why: `OKForest ignores settings it doesn't know, so a misspelled one is lost without a word. This warning catches it, and suggests the setting you probably meant. The same goes for a rule, or a rule's option, in \`rules\`. The settings are \`name\`, \`description\`, \`ignore\`, and \`rules\` ([Settings](${SITE}/docs/settings/)).`,
    example: {
      file: ".okforest/settings.yaml",
      fails: `nmae: Acme knowledge
`,
      findings: ["1:1 Unknown setting `nmae`: did you mean `name`? Unknown settings are ignored."],
      fixed: `name: Acme knowledge
`,
      context: { "index.md": rootIndex(CHURN_ENTRY), "churn.md": churn() },
    },
  },

  "okforest/type-schema": {
    title: "Concepts match their type's JSON Schema",
    why: `OKF lets each team name its types and add any fields it likes ([§4.1](${SPEC}#41-frontmatter)), so nothing in the format keeps a team's \`Metric\` concepts alike. A JSON Schema for the type, in \`.okforest/types/\` (\`metric.schema.json\`), says which fields they carry, what each may hold, and which they must have; every concept of that type must match it. The schema's \`title\` is the type, as concepts write it in \`type\`. OKF's own fields (\`title\`, \`tags\`, \`verified\`, ...) are left to the \`okf/*\` rules, so a schema lists only its type's fields, and can still name one, such as \`tags\`, to narrow it. Under OKF 0.3, a type's own fields are extension keys, starting with \`x-\` ([§4.1](${SPEC}#41-frontmatter)), as \`x-unit\` does here. A schema that can't be used (not JSON, no \`title\`, a second schema for the same type, a \`$ref\` that leads nowhere, or a \`pattern\` that isn't valid or can't be checked in linear time) is reported on its file, and no concept is checked against it; checking a concept also stops with an error if evaluating its schema exceeds 100,000 steps.`,
    example: {
      file: "churn.md",
      fails: churn("x-unit: percentage\n"),
      findings: [
        "2:1 Missing `x-owner`, which the Metric type requires.",
        "5:1 `x-unit` must be one of `percent`, `count`, `usd` (got `percentage`).",
      ],
      fixed: churn("x-unit: percent\nx-owner: data-team@acme.example\n"),
      context: {
        "index.md": rootIndex(CHURN_ENTRY),
        ".okforest/types/metric.schema.json": `{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "title": "Metric",
  "description": "A number the business tracks.",
  "type": "object",
  "properties": {
    "x-unit": { "enum": ["percent", "count", "usd"] },
    "x-owner": { "type": "string", "format": "email" }
  },
  "required": ["x-unit", "x-owner"]
}
`,
      },
    },
  },

  "okforest/type-template": {
    title: "Each type has one template",
    why: `A type can have a template beside its schema, in \`.okforest/types/\` (\`metric.template.md\`): the page a new concept of that type starts as, like GitHub's issue templates. \`okforest new\` and OKForest's new-page form copy it as written, its front matter in its own order and its body, with the new page's \`title\` and \`description\`; guidance for authors goes in HTML comments. A template needn't satisfy its type's schema: an empty field is how it says "fill this in", and the new page is checked like any concept. The template's own \`type\` says which type it's for, so it must have front matter naming one; a second template for the same type is reported, and the first by path is used. A template is never a concept: nothing under \`.okforest/\` is ([Templates](${SITE}/docs/types/#templates)).`,
    example: {
      file: ".okforest/types/metric.template.md",
      fails: `---
status: draft
owner:
---

<!-- What is counted, and over what period. -->

# Definition
`,
      findings: ["1:1 A type template needs a `type`: the type it's for, as concepts write it."],
      fixed: `---
type: Metric
status: draft
owner:
---

<!-- What is counted, and over what period. -->

# Definition
`,
      context: { "index.md": rootIndex(CHURN_ENTRY), "churn.md": churn() },
    },
  },

  "okforest/type-file-name": {
    title: "Naming a type's schema and template",
    why: `A type's schema and template in \`.okforest/types/\` are found by its name: \`okforest types init\` writes \`customer-profile.schema.json\` for \`Customer Profile\`, and people look for a type's files the same way. OKForest reads which type a file is for from inside it (a schema's \`title\`, a template's \`type\`), so a file named for another type still works, but it misleads anyone reading the folder, and it's what renaming a type or splitting a tree leaves behind. The name is the type in lowercase, with a hyphen for each run of spaces and punctuation ([Types](${SITE}/docs/types/#how-a-schema-applies)).`,
    example: {
      file: ".okforest/types/kpi.schema.json",
      fails: METRIC_SCHEMA_JSON,
      findings: [
        "3:3 This schema is for `Metric`, so name it `metric.schema.json`, or make its `title` the type its name says.",
      ],
      fixed: METRIC_SCHEMA_JSON,
      fixedFile: ".okforest/types/metric.schema.json",
      context: { "index.md": rootIndex(CHURN_ENTRY), "churn.md": churn() },
    },
  },

  "okforest/unused-type": {
    title: "Types no concept uses",
    why: `A type's schema and template in \`.okforest/types/\` describe the concepts that give its \`type\`. One that no concept gives checks nothing: often it's left behind when a type is renamed, or when a tree is split and its pages move to another tree ([Scaling](${SITE}/docs/guides/scaling/#how-to-split-a-tree)), and it still offers the type for new pages. A type can also be defined before its first page is written, as a template's are, so this is only noted: remove the files if no page will use the type.`,
    example: {
      file: ".okforest/types/budget.schema.json",
      fails: `{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "title": "Budget",
  "description": "A plan for spending, by period.",
  "type": "object"
}
`,
      findings: [
        "3:3 No concept in this tree has the type `Budget`: if none will, remove `budget.schema.json`.",
      ],
      context: {
        "index.md": rootIndex(CHURN_ENTRY),
        "churn.md": churn(),
        ".okforest/types/metric.schema.json": METRIC_SCHEMA_JSON,
      },
    },
  },

  "okforest/undeclared-type": {
    title: "Types with no schema",
    why: `A tree that describes its types with schemas in \`.okforest/types/\` relies on them: a type's schema checks its concepts' fields, and its template starts new ones. A type its concepts give that has no schema is checked by nothing, and is usually a type that was added without one, or a variant of one that has one. \`okforest types init\` drafts a schema for each such type from its concepts. A tree with no schemas has chosen not to use them, so it's left alone, as is OKF's own \`Attested Computation\`, whose fields OKF defines.`,
    example: {
      file: "churn.md",
      fails: churn(),
      findings: [
        "2:1 `Metric` (1 concept) has no schema in `.okforest/types/`, so its fields aren't checked: add `.okforest/types/metric.schema.json` (`okforest types init` drafts it).",
      ],
      context: {
        "index.md": rootIndex(
          `${CHURN_ENTRY}\n* [Refunds](refunds.md) - When customers get their money back.`,
        ),
        "refunds.md": `---
type: Policy
title: Refunds
description: When customers get their money back.
---

Customers can return any order within 30 days.
`,
        ".okforest/types/policy.schema.json": `{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "title": "Policy",
  "description": "A rule the business follows.",
  "type": "object"
}
`,
      },
    },
  },

  "okforest/similar-type": {
    title: "Near-duplicate types",
    why: `OKF matches types exactly, so \`metric\` and \`Metric\` are two types ([§4.1](${SPEC}#41-frontmatter)): a concept written the other way is missed when people and assistants filter by type, and its type's schema in \`.okforest/types/\` never checks it. OKF lets every team name its own types, so a type OKForest hasn't seen is fine; this warns only about one that nearly matches another the tree uses: the same letters in another case or with other punctuation (\`Product_Summary\`, \`Product Summary\`), a plural (\`Metrics\`), or a small spelling difference (\`Metirc\`). It suggests the one most likely meant: the one with a schema, then the one more concepts use, then the one written as OKF's examples write types, capitalized words with spaces ([Naming conventions](${SITE}/docs/types/#naming-conventions)). \`okforest inventory\` lists the same near-duplicates.`,
    example: {
      file: "retention.md",
      fails: retention("metric"),
      findings: [
        "2:1 Type `metric` (1 concept) looks like `Metric` (1 concept and a schema): did you mean `Metric`?",
      ],
      fixed: retention(),
      context: {
        "index.md": rootIndex(BOTH_ENTRIES),
        "churn.md": churn(),
        ".okforest/types/metric.schema.json": `{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "title": "Metric",
  "description": "A number the business tracks.",
  "type": "object"
}
`,
      },
    },
  },

  "okforest/similar-tag": {
    title: "Near-duplicate tags",
    why: `Tags group concepts across the tree ([§4.1](${SPEC}#41-frontmatter)), so a tag written two ways (\`Churn\` and \`churn\`, \`income statement\` and \`income-statement\`, \`metric\` and \`metrics\`) splits its concepts in two, and a search for one misses the other. This warns about a tag that nearly matches one the tree uses more, or, as often, one written as OKF's examples write tags, in lowercase with hyphens ([Naming conventions](${SITE}/docs/types/#naming-conventions)). To keep a type's tags to an agreed list, name them in its schema ([A type's tags](${SITE}/docs/types/#a-types-tags)).`,
    example: {
      file: "churn.md",
      fails: churn("tags: [revenue, Churn]\n"),
      findings: [
        "5:17 Tag `Churn` (1 concept) looks like `churn` (1 concept): did you mean `churn`?",
      ],
      fixed: churn("tags: [revenue, churn]\n"),
      context: {
        "index.md": rootIndex(BOTH_ENTRIES),
        "retention.md": retention("Metric", "tags: [revenue, churn]\n"),
      },
    },
  },

  "okforest/slug": {
    title: "File names are lowercase slugs",
    why: `A concept's ID is its path without \`.md\` (\`metrics/monthly-churn\`), and OKForest uses it in addresses and citations. Names made of lowercase letters, digits, hyphens, and underscores read the same everywhere: in URLs, without escaping; on file systems that ignore case; and when people and AI assistants type them. Hyphens are usual (\`monthly-churn\`), but a concept named after something that has underscores, such as a table (\`n_day_active_users\`), can keep them, so it's found by that name.`,
    example: {
      file: "Churn Rate.md",
      fails: `---
type: Metric
title: Churn rate
description: The yearly share of customers who cancel.
---

The churn rate is the customers who cancel in a year, divided by the customers at its start.
`,
      findings: [
        "-:- File name `Churn Rate` is not a slug: use lowercase letters, digits, hyphens, and underscores (e.g. `churn-rate`).",
      ],
      fixed: `---
type: Metric
title: Churn rate
description: The yearly share of customers who cancel.
---

The churn rate is the customers who cancel in a year, divided by the customers at its start.
`,
      fixedFile: "churn-rate.md",
      context: { "index.md": rootIndex(CHURN_ENTRY), "churn.md": churn() },
    },
  },

  "okforest/placeholder": {
    title: "Leftover template placeholders",
    why: `Templates and AI drafts leave placeholders behind: \`{{team_name}}\`, \`<concept>\`, \`[INSERT OWNER]\`, or example paths like \`path/to/guide.md\`. Left in a concept, they read as unfinished to people, and an AI assistant may repeat them as if they were facts.`,
    example: {
      file: "churn.md",
      fails: churn("", "Churn is reported to {{team_name}} every month."),
      findings: ["7:22 Unrendered template placeholder `{{team_name}}`."],
      fixed: churn("", "Churn is reported to the finance team every month."),
      context: { "index.md": rootIndex(CHURN_ENTRY) },
    },
  },

  "okforest/human-actor": {
    title: "human: is for one person",
    why: `OKF writes a person as \`human:<id>\` and a group as \`team:<id>\` ([§7](${SPEC}#7-actor-convention)), and only a person's check makes a concept human-reviewed ([§5.3](${SPEC}#53-trust-tiers)): a team's name doesn't say who did the check, so it counts as machine-confirmed. A group written as \`human:\` claims a review that nobody has put their name to. This rule checks each \`human:\` actor (\`generated.by\`, \`verified[].by\`, and a source's \`author\`), and guesses from the name: one that ends in a word such as \`team\`, \`group\`, or \`committee\`, or starts with \`team\` without ending in a role (\`human:team-lead\` is fine). If a person's name sets it off, turn it off under \`rules\` in the tree's [settings](${SITE}/docs/settings/#rules).`,
    example: {
      file: "churn.md",
      fails: churn("verified: { by: human:finance-team, at: 2026-09-01T00:00:00Z }\n"),
      findings: [
        "5:13 `human:finance-team` looks like a group, but `human:` is for one person. Name the person, or use `team:finance-team`. A `team:` check counts as machine-confirmed.",
      ],
      fixed: churn("verified: { by: human:jane@acme.example, at: 2026-09-01T00:00:00Z }\n"),
      context: { "index.md": rootIndex(CHURN_ENTRY) },
    },
  },

  "okforest/wikilink": {
    title: "Standard links, not [[wikilinks]]",
    why: `\`[[Page name]]\` links come from note-taking tools, most often [Obsidian](https://obsidian.md/) (also Logseq, Foam, and wikis). They name a page without saying where it is, so GitHub, AI assistants, and other markdown tools can't follow them. OKF uses standard markdown links, with a path ([§6.1](${SPEC}#61-links-between-concepts)). In Obsidian, turn off **Settings → Files and links → Use [[Wikilinks]]** and set **New link format** to **Relative path to file**, so new links are standard ones. Avoid **Absolute path in vault**, which writes paths without a leading \`/\`, so they resolve from each file's own folder and break.`,
    example: {
      file: "churn.md",
      fails: churn("", "Churn counts the cancellations in [[Customers]]."),
      findings: [
        "7:35 `[[Customers]]` is a wikilink, not an OKF link: write `[Customers](customers.md)` with the concept's path.",
      ],
      fixed: churn("", "Churn counts the cancellations in [Customers](/customers.md)."),
      context: {
        "index.md": rootIndex(
          `${CHURN_ENTRY}\n* [Customers](customers.md) - One row per customer.`,
        ),
        "customers.md": `---
type: Table
title: Customers
description: One row per customer.
---

One row per customer, with the date they joined and the date they cancelled.
`,
      },
    },
  },

  "okforest/claude-md": {
    title: "AGENTS.md, not CLAUDE.md",
    why: `[\`AGENTS.md\`](https://agents.md/) is the open convention for the instructions people write for AI agents that work on a repository, and most coding agents read it. Claude Code does too, since [version 2.1.277](https://code.claude.com/docs/en/changelog#2-1-277) (September 18, 2026), so a \`CLAUDE.md\` beside an \`AGENTS.md\`, or one that only imports it (\`@AGENTS.md\`), is no longer needed. Instructions kept only in \`CLAUDE.md\` speak only to Claude Code: other agents, and [OKForest's AI](${SITE}/docs/app/changing-a-tree/#drafting-with-ai), which reads \`AGENTS.md\` whatever provider it runs on, don't see them. Rename \`CLAUDE.md\` to \`AGENTS.md\`, or, where an \`AGENTS.md\` is already beside it, move what it says there and delete it. A folder can have its own \`AGENTS.md\` for the files under it; the nearest one wins. This rule checks the tree's own folders: a \`CLAUDE.md\` above the tree, elsewhere in its repository, isn't part of it. A tree at its repository's root lists both in [\`ignore:\`](${SITE}/docs/settings/#files-that-are-not-concepts), as here, since neither is a concept.`,
    example: {
      file: "CLAUDE.md",
      fails: `# Instructions for agents

Write each concept's description in one sentence.
`,
      findings: [
        "1:1 Rename `CLAUDE.md` to `AGENTS.md`: agents of every provider read `AGENTS.md`, Claude Code too since 2.1.277, while only Claude Code reads `CLAUDE.md`.",
      ],
      fixed: `# Instructions for agents

Write each concept's description in one sentence.
`,
      fixedFile: "AGENTS.md",
      context: {
        "index.md": rootIndex(CHURN_ENTRY),
        "churn.md": churn(),
        ".okforest/settings.yaml": "ignore:\n  - AGENTS.md\n  - CLAUDE.md\n",
      },
    },
  },

  "okforest/d2-syntax": {
    title: "D2 diagrams are valid",
    why: `[D2](https://d2lang.com/) is a language for writing diagrams as text, and OKForest draws \`d2\` code blocks as diagrams. This check compiles each one with D2's own compiler and reports the first syntax error, with its line; the [D2 tour](https://d2lang.com/tour/intro/) teaches the syntax. The CLI checks D2 only when \`@d2lang/d2\` is installed alongside it ([diagram checks](${SITE}/docs/cli/#diagram-checks)); otherwise the blocks are reported as [\`okforest/diagram-unchecked\`](${SITE}/docs/rules/okforest/diagram-unchecked/). The GitHub Action always checks them.`,
    example: {
      file: "churn.md",
      fails: churn(
        "",
        `How a cancellation reaches the churn report:

\`\`\`d2
billing -> warehouse: nightly export
warehouse -> {
\`\`\``,
      ),
      findings: [
        "11:1 D2 syntax error: connection missing destination",
        "11:14 D2 syntax error: maps must be terminated with }",
      ],
      fixed: churn(
        "",
        `How a cancellation reaches the churn report:

\`\`\`d2
billing -> warehouse: nightly export
warehouse -> report: monthly churn
\`\`\``,
      ),
      context: { "index.md": rootIndex(CHURN_ENTRY) },
    },
  },

  "okforest/mermaid-syntax": {
    title: "Mermaid diagrams are valid",
    why: `[Mermaid](https://mermaid.js.org/) is a language for writing diagrams as text, and OKForest draws \`mermaid\` code blocks as diagrams. This check parses each one with Mermaid's own parser and reports the first syntax error, with its line; the [syntax reference](https://mermaid.js.org/intro/syntax-reference.html) covers every diagram type. The CLI checks Mermaid only when \`mermaid\` is installed alongside it ([diagram checks](${SITE}/docs/cli/#diagram-checks)); the GitHub Action always checks it.`,
    example: {
      file: "churn.md",
      fails: churn(
        "",
        `How a cancellation reaches the churn report:

\`\`\`mermaid
flowchart LR
  billing --> warehouse
  warehouse -->
\`\`\``,
      ),
      findings: ["12:16 Mermaid syntax error: Expected a node id, got the end of the text."],
      fixed: churn(
        "",
        `How a cancellation reaches the churn report:

\`\`\`mermaid
flowchart LR
  billing --> warehouse
  warehouse --> report
\`\`\``,
      ),
      context: { "index.md": rootIndex(CHURN_ENTRY) },
    },
  },

  "okforest/diagram-unchecked": {
    title: "Diagrams it couldn't check",
    why: `A diagram's syntax couldn't be checked here, so this is only a note: the diagram may be fine. It happens when the diagram tool isn't installed alongside the CLI (\`npx -p okforest -p @d2lang/d2 -p mermaid okforest validate .\` installs both; see [diagram checks](${SITE}/docs/cli/#diagram-checks)), or when a Mermaid diagram goes over one of the limits Mermaid sets on what it draws, such as subgraphs nested over 100 deep. There is nothing to fix: check those diagrams by viewing them.`,
    example: {
      file: "churn.md",
      fails: churn(
        "",
        `Why customers cancelled last quarter:

\`\`\`mermaid
pie title Reasons for cancelling
  "Price" : 42
  "Switched provider" : 31
  "No longer needed" : 27
\`\`\``,
      ),
      findings: [
        "9:1 Mermaid diagram not checked: Install `mermaid` alongside okforest to check Mermaid syntax.",
      ],
      context: { "index.md": rootIndex(CHURN_ENTRY) },
      without: ["mermaid"],
    },
  },
}
