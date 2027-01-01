# OKForest CLI

[![npm — okforest](https://img.shields.io/npm/v/okforest?label=okforest)](https://www.npmjs.com/package/okforest)
[![npm — @okforest/validate](https://img.shields.io/npm/v/%40okforest%2Fvalidate?label=%40okforest%2Fvalidate)](https://www.npmjs.com/package/@okforest/validate)
[![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-green)](./LICENSE)
[![CI](https://github.com/okforest/cli/actions/workflows/ci.yaml/badge.svg)](https://github.com/okforest/cli/actions/workflows/ci.yaml)
[![Coverage](https://codecov.io/gh/okforest/cli/graph/badge.svg)](https://codecov.io/gh/okforest/cli)

Validate, inventory, and scaffold [Open Knowledge Format (OKF)](https://github.com/open-knowledge-format/open-knowledge-format)
trees, 0.2 and 0.3. Deterministic: no model calls, no network, the same results on
every machine, and the same code that runs inside [OKForest](https://www.okforest.ai).

```sh
npx okforest validate .
```

It needs Node.js 22 or later. `npx` runs it without installing anything; to
run `okforest` directly, `npm install --global okforest`, or in a repository
`npm install --save-dev okforest`, so everyone and CI run the same version.

| Package                                   | What it is                                                                                                                                          |
| ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`okforest`](packages/okforest)           | The CLI: `validate`, `rule`, `inventory`, and `init`.                                                                                               |
| [`@okforest/validate`](packages/validate) | The validation rules, as a library with structured findings.                                                                                        |
| [`@okforest/okf`](packages/okf)           | Read an OKF tree into a model: concepts, links, backlinks, trust tiers, staleness, and the metadata inventory. Runs in Node, browsers, and Workers. |

## Commands

**`okforest validate [path] [--format text|json]`** checks a tree against the
OKF specification, by the version its root `index.md` declares, and OKForest
conventions. It exits 1 when there are
errors, and 2 when it couldn't check the tree, such as a path that doesn't
exist; warnings and info never fail, so a conformant bundle with, say,
broken links still passes (the spec says never to reject a bundle for those).
`--format json` writes a versioned document for CI and tools. Each finding
names its rule, and every rule has a page explaining it at
`https://www.okforest.ai/docs/rules/<rule id>/`; the text output ends with
those links for the rules that reported something, and `okforest rule <rule
id>` explains one in the terminal.

**`okforest inventory [path] [--format text|json]`** lists every type, tag, and
frontmatter key in use, with counts, lifecycle and trust totals, and likely
near-duplicates (`e-commerce` and `ecommerce`, `Policy` and `Policies`).

**`okforest init [path] [--name <name>]`** creates a repository for a tree,
laid out as the company template is: an empty bundle in `okf/` (a root
`index.md` declaring `okf_version: "0.3"`, `log.md`, and
`.okforest/settings.yaml` with the bundle's `name`, `--name`, defaulting to
the folder's name), a `README.md` with a setup checklist, an `AGENTS.md` for
AI agents, a `.gitignore`, Dependabot for the workflow's actions, and a CI
workflow that scans for secrets and validates every pull request with the
OKForest Validate action. For a company's tree, with its folders, types, and draft starter
concepts, start from the template repository
[okforest/template-company-knowledge](https://github.com/okforest/template-company-knowledge)
instead (**Use this template**, or `npx giget
gh:okforest/template-company-knowledge acme-knowledge`); for your own, see
[Your own template](https://www.okforest.ai/docs/cli/#your-own-template).

A new tree declares OKF 0.3. For one on OKF 0.2, use the last version that
made them: `npx okforest@0.15.0 init`.

**`okforest rule [rule] [--format text|json]`** explains a rule: why it exists,
an example that breaks it, what `okforest validate` reports for it, and the
fix, the same as its page on the web, offline. `okforest rule okf/type`, for
example; with no rule, it lists them all. A coding agent that runs `okforest
validate` can run it to learn how to fix what it found; `--format json` gives
the same as data.

**`okforest new <type> <file> [--title <title>] [--description <text>] [--root <path>]`**
creates a concept of a type at a path in the tree, from the type's
[template](#type-templates) when it has one (otherwise with just its `type`,
`title`, and `description`), lists it in its folder's `index.md` when there is
one, and shows what's left to fill in on it. Run it from the tree's root
folder, or name that with `--root` (`okf`, in a repository `okforest init`
made); it warns when the folder doesn't look like a tree's root.

**`okforest types init [path] [--type <type>]... [--dry-run]`** drafts a
[type schema](#type-schemas) for each type in use that has none, from what its
concepts hold: each field beyond OKF's, typed by its values, with a format,
allowed values, or `required` where every concept agrees, so they all match
it. It never overwrites a file; `--dry-run` prints the drafts instead.

Every command exits 0 when it succeeds, and 2 when it couldn't run, with the
reason on stderr; only `validate` exits 1.

### Diagram checks

D2 and Mermaid syntax checks (`d2` and `mermaid` code blocks) use
optional packages, about 200 MB together, so the CLI stays small without them.
Install them alongside `okforest` to enable the checks:

```sh
npx -p okforest -p @d2lang/d2 -p mermaid okforest validate .
```

Without them, diagram blocks are reported as not checked (`info`). Mermaid
checks need Mermaid 13 or later, which parses every diagram type without a
browser; a diagram over one of Mermaid's limits (such as subgraphs nested over
100 deep) is reported as not checked too.

### In GitHub Actions

[OKForest Validate](https://github.com/okforest/validate-action) runs the same
rules on every pull request, annotates each finding on its file and line, and
lists them all in the job summary. It includes the diagram checks, and scans
the repository and its Git history for secrets first; there is nothing to
install.

```yaml
steps:
  - uses: actions/checkout@v7
    with:
      fetch-depth: 0 # so the secret scan covers the full history
  - uses: okforest/validate-action@v2
```

## Rules

Each tree is checked by the OKF version its root `index.md` declares:
`okf_version: "0.3"` gets OKF 0.3's rules, and `"0.2"`, or no version, keeps
0.2's, so a tree moves to a new version when it says so. Errors are what that
version of the OKF specification requires; warnings and info are what it
recommends, plus OKForest conventions. Each rule's page on the site
([www.okforest.ai/docs/rules](https://www.okforest.ai/docs/rules/)) explains
it in more detail.

**OKF specification**

| Rule                       | Severity | Checks                                                                                                                                                                                         |
| -------------------------- | -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `okf/actor`                | warning  | `generated.by`, `verified[].by`, and `sources[].author` follow the actor convention: `<producer>/<version>`, or `<scheme>:<id>` such as `human:<id>`, `team:<id>`, or `process:<id>` (OKF §7). |
| `okf/attested-computation` | error    | An Attested Computation has a `runtime`, well-formed `parameters`, `executor`, and `attester`, and a computation (a `computation` path or a code block under `# Computation`) (OKF §10).       |
| `okf/broken-link`          | warning  | Links within the tree point at files that exist (a warning: OKF says never reject a bundle for broken links, §6.1, §11).                                                                       |
| `okf/datetime`             | error    | Timestamps are ISO 8601 date-times with an explicit UTC offset, e.g. `2026-06-30T14:00:00Z`, or dates, e.g. `2026-06-30` (OKF §5).                                                             |
| `okf/description`          | warning  | Concepts have a one-sentence `description` (recommended, OKF §4.1).                                                                                                                            |
| `okf/extension-key`        | warning  | Under OKF 0.3, frontmatter keys OKF doesn't define start with `x-`, such as `x-owner` (OKF §4.1).                                                                                              |
| `okf/field-types`          | warning  | `title`, `description`, and `resource` are strings, and `tags` is a list of strings (OKF §4.1).                                                                                                |
| `okf/footnote-source`      | warning  | In a concept that has `sources` with `id`s, every footnote label matches one of them (OKF §5.1 per-claim attribution).                                                                         |
| `okf/frontmatter`          | error    | Frontmatter blocks parse as YAML, and under OKF 0.2 every concept starts with one (OKF §4, §11).                                                                                               |
| `okf/generated`            | error    | `generated` is a mapping with a required `by` actor (OKF §5.2).                                                                                                                                |
| `okf/index-entries`        | warning  | index.md lists its directory as `* [Title](path) - description` entries under headings (OKF §8), each once in a list.                                                                          |
| `okf/index-frontmatter`    | error    | index.md files carry no frontmatter, except the bundle-root index.md: `okf_version`, and from OKF 0.3 the bundle's `title`, `description`, `license`, and extension keys (OKF §8, §12).        |
| `okf/index-scope`          | warning  | index.md lists its own directory's contents (OKF §8): each entry points within the directory.                                                                                                  |
| `okf/legacy-v01`           | info     | Flags OKF v0.1 conventions superseded in v0.2: `timestamp` and a body `# Citations` list (OKF Appendix B).                                                                                     |
| `okf/log-date`             | error    | log.md groups entries under second-level headings in ISO 8601 `YYYY-MM-DD` form (OKF §9).                                                                                                      |
| `okf/log-frontmatter`      | error    | Under OKF 0.3, log.md files carry no frontmatter (OKF §9).                                                                                                                                     |
| `okf/log-order`            | warning  | log.md lists its dates newest first, each once (OKF §9).                                                                                                                                       |
| `okf/not-a-concept`        | warning  | Under OKF 0.3, a `.md` file without frontmatter or a `type` isn't a concept: consumers skip it (OKF §3.2).                                                                                     |
| `okf/okf-version`          | info     | The bundle-root index.md declares its OKF version, as a quoted string: `okf_version: "0.3"` (OKF §12).                                                                                         |
| `okf/sources`              | error    | `sources` is a list of mappings, each with a `resource`, unique `id`s, and well-formed credibility signals (OKF §5.1).                                                                         |
| `okf/draft-verified`       | warning  | A `draft` isn't verified as it stands: a draft is not reviewed yet (OKF §5.3, §5.4).                                                                                                           |
| `okf/status`               | warning  | `status` is one of `draft`, `stable`, or `deprecated`, and `superseded_by` goes with `deprecated` (OKF §5.4).                                                                                  |
| `okf/title`                | warning  | Concepts have a `title` (recommended, OKF §4.1).                                                                                                                                               |
| `okf/type`                 | error    | Under OKF 0.2, every concept's frontmatter has a non-empty string `type` (OKF §4.1, §11).                                                                                                      |
| `okf/verified`             | error    | `verified` is a `{ by, at }` mapping or a list of them (OKF §5.2).                                                                                                                             |

**OKForest conventions**

| Rule                           | Severity | Checks                                                                                                                                                                                                   |
| ------------------------------ | -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `okforest/claude-md`           | warning  | Instructions for AI agents are in `AGENTS.md`, which agents of every provider read (Claude Code too, since 2.1.277), not `CLAUDE.md`, which only Claude Code reads.                                      |
| `okforest/d2-syntax`           | error    | `d2` code blocks are valid D2 (diagrams as code).                                                                                                                                                        |
| `okforest/diagram-unchecked`   | info     | Reports diagram blocks whose syntax could not be checked (tool not installed or unsupported here).                                                                                                       |
| `okforest/human-actor`         | warning  | A `human:` actor names one person, not a group such as `human:finance-team`, which is `team:` (OKF §7).                                                                                                  |
| `okforest/mermaid-syntax`      | error    | `mermaid` code blocks are valid Mermaid (diagrams as code).                                                                                                                                              |
| `okforest/okf-version-current` | warning  | The tree declares the current OKF version, 0.3: one behind it should move when ready, and one ahead of this validator needs a newer one.                                                                 |
| `okforest/placeholder`         | warning  | Bodies contain no unrendered template placeholders (`{{name}}`, `<concept>`, `[INSERT ...]`) or example link paths (`path/to/...`).                                                                      |
| `okforest/settings`            | error    | `.okforest/settings.yaml` (spelled `.yaml`) holds well-formed settings: a `name` of up to 100 characters, a `description` of up to 4,000, `ignore` globs, and `rules` with the severities they may have. |
| `okforest/settings-keys`       | warning  | `.okforest/settings.yaml` uses only the settings, rules, and options OKForest knows; others, such as a misspelled key, are ignored.                                                                      |
| `okforest/similar-tag`         | warning  | A concept's tags aren't near-duplicates (case, punctuation, plural, or spelling) of tags more concepts use.                                                                                              |
| `okforest/similar-type`        | warning  | A concept's `type` isn't a near-duplicate (case, punctuation, plural, or spelling) of a type more concepts use, or one with a schema.                                                                    |
| `okforest/slug`                | warning  | File and directory names of concepts are slugs: lowercase letters, digits, hyphens, and underscores.                                                                                                     |
| `okforest/type-file-name`      | warning  | A type's schema and template in `.okforest/types/` are named for it: `Customer Profile` in `customer-profile.schema.json` and `customer-profile.template.md`.                                            |
| `okforest/type-schema`         | error    | Concepts match their type's JSON Schema in `.okforest/types/`, and each schema there is a usable JSON Schema for one type.                                                                               |
| `okforest/type-template`       | error    | Each type template in `.okforest/types/` starts with front matter naming its `type`, and a type has one template.                                                                                        |
| `okforest/undeclared-type`     | info     | In a tree with type schemas, each type its concepts give has one in `.okforest/types/`.                                                                                                                  |
| `okforest/unused-type`         | info     | Each type schema and template in `.okforest/types/` is for a type some concept in the tree gives.                                                                                                        |
| `okforest/wikilink`            | warning  | Concepts link with standard markdown links, not `[[wikilinks]]` (OKF §6.1).                                                                                                                              |

## What counts as a concept

Under OKF 0.3, a `.md` file is a concept when its frontmatter has a `type`.
One without, such as a `README.md`, isn't: it's skipped (not counted, checked,
or linked to as a concept), with an `okf/not-a-concept` warning to say so. Under OKF 0.2, every `.md` file is a
concept except `index.md` and `log.md` (reserved by OKF). Either way, files
and folders whose names start with `.` (`.okforest/`, `.git/`, `.github/`)
aren't part of the tree. Leave out other files that aren't concepts with
`ignore:` globs in `.okforest/settings.yaml`:

```yaml
ignore:
  - README.md
  - FOLLOWUPS.md
  - drafts/
```

## Changing the rules

A tree can turn a rule off, change its severity, or, for `okf/broken-link`,
allow links that are broken on purpose, such as those to source code beside
the tree. `rules:` in `.okforest/settings.yaml` applies wherever the tree is
validated:

```yaml
rules:
  okforest/similar-tag: off
  okforest/placeholder: error # off, info, warning, or error
  okf/broken-link:
    severity: warning
    allow: # globs, matched against links
      - "../../apps/**"
```

An `allow` glob matches the link, not the file it leads to. `../../apps/**` is
for pages two folders down, and `**/apps/**` for any page. One that starts
with `/` matches links that do, from the tree's root. A link's `?query` or
`#heading` doesn't count, and `apps/**` doesn't cover `apps/../secret.md`.

What OKF requires (the `okf/` rules that are errors) is always an error, and
`okforest/settings` and `okforest/settings-keys`, which find mistakes in this
file, can't be off. `okforest validate` ends with how many rules the tree
relaxes, and `--format json` lists every rule it changes in `adjusted`.

## Settings

Every setting in `.okforest/settings.yaml` is optional, and each is described in
[Settings](https://www.okforest.ai/docs/settings/). For completion and checks
while you edit the file, it can start with a
[JSON Schema](https://www.okforest.ai/schemas/settings.schema.json) comment,
which editors with the YAML language server (VS Code's YAML extension, and
others) read; `okforest init` writes it:

```yaml
# yaml-language-server: $schema=https://www.okforest.ai/schemas/settings.schema.json
```

The schema ships in `@okforest/validate` too
(`@okforest/validate/settings.schema.json`), and a test keeps it in step with
the `okforest/settings` and `okforest/settings-keys` rules.

## Type schemas

A type can have a [JSON Schema](https://json-schema.org/) for its concepts'
frontmatter in `.okforest/types/`, one `<type>.schema.json` file a type, and
every concept of that type must match it (the `okforest/type-schema` rule).
The schema's `title` is the type, as concepts write it in `type`:

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "title": "Customer",
  "description": "An organization that buys from us.",
  "type": "object",
  "properties": {
    "relationship": { "enum": ["prospect", "active", "former"] },
    "account_owner": { "type": "string", "format": "email" },
    "since": { "type": "string", "format": "date" }
  },
  "required": ["relationship"]
}
```

A schema lists only its type's own fields: OKF's (`title`, `tags`,
`verified`, ...) are checked by the `okf/*` rules, and left out of what a
schema checks unless it names them in `properties`, to narrow `tags`, say.
So `"additionalProperties": false` rejects fields the type doesn't have,
without rejecting OKF's. Editors check a `.schema.json` file against JSON
Schema itself as you write it. `okforest types init` drafts a schema for each
type from its concepts, to start from.

## Type templates

A type can also have a template beside its schema, `<type>.template.md`: the
page a new concept of that type starts as, like GitHub's issue templates.
`okforest new` (and OKForest's new-page form) copies it as written, its front
matter in its own order and its body, with the new page's `title` and
`description` put in place. Guidance for authors goes in HTML comments, which
readers don't see:

```markdown
---

type: Metric
title:
status: draft
owner:
tags: [metric]
---

<!-- One sentence: what is counted, and over what period. -->

# Definition

<!-- The exact calculation, including what's left out. -->
```

The template's own `type` says which type it's for. It needn't satisfy the
type's schema: an empty `owner:` is how it says "fill this in", and the new
page is checked like any concept, so `okforest new` shows what's left. A
template is never a concept (nothing under `.okforest/` is); the
`okforest/type-template` rule checks that each one names its type, and that a
type has one. A type's schema and template are named for it
(`customer-profile.schema.json` and `customer-profile.template.md` for
`Customer Profile`, as `okforest/type-file-name` checks), and the type rules
note what drifts: a type no concept gives any more (`okforest/unused-type`,
often left by a renamed type or a split tree), and, in a tree with schemas, a
type its concepts give that has none (`okforest/undeclared-type`).

```sh
npx okforest new Metric metrics/churn.md --title "Monthly churn"
```

## Development

See [CONTRIBUTING.md](CONTRIBUTING.md). Test fixtures include Google's OKF
sample bundles (Apache 2.0, see [fixtures/okf-samples/NOTICE](fixtures/okf-samples/NOTICE)).

OKF is an open specification published by Google; OKForest is independent and
not endorsed by Google.

Open source under [Apache-2.0](LICENSE) · © Preneur LLC · OKForest™ is a
trademark of Preneur LLC ([trademark policy](https://www.okforest.ai/trademarks/)).
