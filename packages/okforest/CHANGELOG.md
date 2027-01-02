# okforest

## 0.25.0

### Patch Changes

- Updated dependencies [76cfbd7]
  - @okforest/validate@0.25.0
  - @okforest/okf@0.25.0

## 0.24.0

### Minor Changes

- 73362a8: The CLI is easier to recover from a mistake with, for people, CI, and AI agents:
  
  - `okforest --help` and `okforest validate --help` list the exit codes: 0 for success, 1 when `validate` finds errors, and 2 when the command couldn't run. An unforeseen failure, such as a folder it can't write to, now exits 2 as well, rather than 1.
  - A mistyped command or option gets a suggestion: `okforest validate --fromat json` asks whether you meant `--format`.
  - `okforest new` warns when the folder doesn't look like a tree's root (no `index.md` or `.okforest` folder), and suggests `--root okf` when there's a tree there. The main help shows `--root` too.
  - Piping to a command that stops reading early, such as `okforest validate . | head -1`, no longer ends in a stack trace, and keeps the exit code.
- d1be26b: A new rule, `okforest/human-actor`, warns when a `human:` actor looks like a group, such as `human:finance-team`. Only `human:` makes a concept human-reviewed, and it's for one person: name the person, or use `team:`, whose check counts as machine-confirmed.
  
  It checks `generated.by`, `verified[].by`, and `sources[].author`, and guesses from the name. If it's wrong about someone, turn it off under `rules` in `.okforest/settings.yaml`.
- a9ef102: A tree can change the rules it's checked by, with `rules` in `.okforest/settings.yaml`:
  
  ```yaml
  rules:
    okforest/similar-tag: off
    okforest/placeholder: error
    okf/broken-link:
      allow:
        - "../../apps/**"
  ```
  
  - Each rule can be `off`, `info`, `warning`, or `error`. What OKF requires is always an error, and the two rules that check the settings can't be off.
  - `okf/broken-link` takes `allow`: globs for links that are broken on purpose, matched against the link.
  - A mistake in `rules` is reported, with the nearest match, and that entry is ignored.
  - `okforest validate` ends with how many rules the tree relaxes. `--format json` and `ValidationResult` list every rule it changes, in `adjusted`.
  
  In `@okforest/validate`, `validate` and `treeChecker` read the setting from the tree. A caller's own `severity` comes before it.
  
  `globMatcher`, new in `@okforest/okf`, replaces `globToRegExp`, which is removed (`globMatcher(glob)(path)` instead of `globToRegExp(glob).test(path)`): some globs made a regular expression that took exponential time. `ignore` uses it too, so a settings file can't hang validation. A YAML value that contains itself no longer crashes it either.
  
  `okf/broken-link` now reads a path in the front matter as it reads a link: `resource: my%20file.md` finds `my file.md`.

### Patch Changes

- 544c34a: Fixes from a review of the code:
  
  - A timestamp without its seconds (`2026-06-30T14:00Z`), or without a colon in its offset (`+0000`), passed `okf/datetime` but wasn't read, so its page showed as unverified or stale. It's read now, as is a leap second. OKF 0.3 doesn't allow the shorter forms, so a 0.3 tree that has them now gets an `okf/datetime` error. Under 0.2 they're still fine.
  - `okforest types init` no longer crashes when two types share a file's name (`Foo` and `foo`), or when `--type` names one twice.
  - `okf/broken-link` leaves addresses such as `//cdn.acme.example/spec.pdf` in the front matter alone.
  - `okforest init` says so when its path is a file, or a folder it can't read.
  - `okforest new` writes an index entry that works when a title or description has line breaks, or a file or folder name has spaces or parentheses.
- 67f5576: Large trees are faster:
  
  - `okforest new` parses the tree once, not twice: 1.4 seconds rather than 2.6 on a tree of 2,600 concepts.
  - Files are read 32 at a time rather than one by one.
  - `okf/index-entries` looks through the tree's files only for an index that lists nothing. It took 1.5 seconds on a tree of 48,000 files with 9,600 indexes.
  - `@okforest/okf/node` exports `readOutline`, which reads a tree's outline (its files, settings, type schemas, and templates) reading no page but the root `index.md`.
- 54f86cd: Files that crashed OKForest, or took it seconds to read, no longer do:
  
  - Front matter or settings with an alias YAML can't read, such as `title: *Important*` or a few lines of aliases that expand to millions of values, crashed every command. It's an error now, where it's written.
  - A `status` or `stale_after` that's a mapping with a `toString` key crashed every command.
  - `okforest/type-schema` reports a `$ref` whose path runs back through itself, a `$ref` to something the schema doesn't hold (`#/toString`), and a schema too deep to check. The first and last crashed it. It also finds `$anchor`s faster in a schema that refers to them thousands of times.
  - Markdown nested thousands deep no longer crashes the parser.
  - `okforest/placeholder` reads a long line in time proportional to its length. A tag with 2,500 spaces took 3 seconds. It and `okforest/wikilink` also find where each one is faster in a long paragraph with thousands.
  - `okforest inventory` and the rules that look for near-duplicate types and tags compare long or numerous ones faster. Two tags of 20,000 characters took 5 seconds.
  - `okforest new` refuses a path on another Windows drive (`C:/notes.md`), and any file or folder whose name starts with a dot, which OKF leaves out of the tree.
- 89b8416: A type schema's `pattern` and `patternProperties` regular expressions, and `format: "url"`, can no longer hang validation through catastrophic backtracking (#130):
  
  - `pattern` and `patternProperties` now run through a linear-time ECMA-262 `u`-flag matcher (with lookarounds supported) instead of V8's backtracking engine. Patterns such as `^(a+)+$` and `^(a|a)*$` finish in under a millisecond on adversarial inputs, while ordinary patterns (such as `^[a-z0-9]+(?:-[a-z0-9]+)*$`) behave as before. A few edge cases on emoji and other astral characters also now match the spec rather than V8's plain `.test()` quirks.
  - `usableSchemas()` and `okforest/type-schema` now report invalid `pattern` values (syntax errors or non-strings) and patterns that can't be checked in linear time (backreferences, inline flags such as `(?i:...)`, more than 100 nested groups, more than 100 lookarounds, more than 5,000 NFA states / 20,000 expansion steps per pattern, or more than 25,000 total NFA states / 100,000 total expansion steps across a schema) on the schema file at their line and column, instead of failing later against each concept. Repeated patterns in a schema memoize results per value during validation so each `(pattern, value)` pair runs once.
  - Fixed exponential and quadratic backtracking in `@cfworker/json-schema`'s built-in `format: "url"` check.
- 73f2adc: A type schema with a doubled `$ref` / `allOf` chain no longer hangs or exhausts memory during frontmatter validation (#131):
  
  - `checkFrontmatter()` and `okforest/type-schema` now cap subschema evaluation at 100,000 steps per concept and report an error on the concept when exceeded (unusually large frontmatter values requiring more than 100,000 subschema checks also hit this cap; per-step work such as `uniqueItems` on very long lists is not counted per pair).
  - Filtering nested `anyOf`/`oneOf`/`not` errors is now linear in the number of errors rather than quadratic.
  - Frontmatter validation caps output at 500 findings per concept (with a summary of omitted findings) and truncates `enum` messages after 20 values so repeated large-`enum` failures stay small in memory and output.
- Updated dependencies [d1be26b]
- Updated dependencies [544c34a]
- Updated dependencies [67f5576]
- Updated dependencies [54f86cd]
- Updated dependencies [89b8416]
- Updated dependencies [73f2adc]
- Updated dependencies [a9ef102]
- Updated dependencies [88fb57f]
  - @okforest/validate@0.24.0
  - @okforest/okf@0.24.0

## 0.23.0

### Minor Changes

- d11d5c9: `okforest init` writes a shorter workflow: [OKForest Validate v2](https://github.com/okforest/validate-action/releases/tag/v2.0.0) scans for secrets itself, so new repositories no longer carry their own Betterleaks version, install and scan steps, or `.betterleaks.toml`. To move an existing repository, see [Moving from v1](https://github.com/okforest/validate-action#moving-from-v1).

### Patch Changes

- @okforest/okf@0.23.0
  - @okforest/validate@0.23.0

## 0.22.3

### Patch Changes

- 4fe3349: In an OKF 0.3 tree, `okf/broken-link` now reports a `sources[].resource` path written from the tree's root without its leading `/`, such as `policies/refunds.md` in a concept in another folder, as it already did for `resource` and the other path fields. OKF 0.3 resolves such a path from the concept's folder, so it's easy to miss when moving a tree from 0.2. A source may describe a scope instead of giving a path, so a bare value that names no file from the tree's root is still left alone.
- Updated dependencies [4fe3349]
  - @okforest/okf@0.22.3
  - @okforest/validate@0.22.3

## 0.22.2

### Patch Changes

- e022886: `usableSchemas(types)` decides which of a tree's type schemas are usable, by type, and returns any problems in the others (with file, key path, and line and column), as `okforest/type-schema` does. It's exported from `@okforest/validate` and `@okforest/validate/frontmatter` alongside `checkFrontmatter`. The `okforest/type-schema` rule now uses it directly, reporting the same findings as before.
- Updated dependencies [e022886]
  - @okforest/okf@0.22.2
  - @okforest/validate@0.22.2

## 0.22.1

### Patch Changes

- db42ce0: D2 diagrams are checked with D2.js 0.5 (D2 v0.12): `@okforest/validate`'s optional `@d2lang/d2` peer is now `^0.5.0`, so install `@d2lang/d2@^0.5.0` alongside it. `okforest/d2-syntax` reads diagrams as [D2 v0.12](https://github.com/d2lang/d2/releases/tag/v0.12.0) does: named ports and connections to connections pass, and a shape named `layout` must be quoted.
- Updated dependencies [db42ce0]
  - @okforest/okf@0.22.1
  - @okforest/validate@0.22.1

## 0.22.0

### Minor Changes

- 87face6: The `diagrams.mermaid.renderer` setting is gone: OKForest now always draws Mermaid diagrams with Mermaid itself. `okforest/settings` no longer checks `diagrams`, and `okforest/settings-keys` warns that it's an unknown setting, so remove it from `.okforest/settings.yaml`. `@okforest/okf` drops `TreeSettings.diagrams`, `DiagramSettings`, `MermaidRenderer`, and `MERMAID_RENDERERS`.

### Patch Changes

- Updated dependencies [87face6]
  - @okforest/okf@0.22.0
  - @okforest/validate@0.22.0

## 0.21.0

### Minor Changes

- d55796c: Diagram checks use Mermaid 13 (the optional `mermaid` peer is now `^13.0.0`). Mermaid 13 parses every diagram type without a browser, so pie charts, git graphs, architecture diagrams, and the rest are checked rather than reported as `okforest/diagram-unchecked`. A Mermaid syntax error is reported in Mermaid 13's words at its line and column (`Expected a node id, got the end of the text.`), and a diagram over one of Mermaid's limits, such as subgraphs nested over 100 deep, is reported as not checked.

### Patch Changes

- Updated dependencies [d55796c]
  - @okforest/okf@0.21.0
  - @okforest/validate@0.21.0

## 0.20.6

### Patch Changes

- 1e14415: `checkFrontmatter(schema, frontmatter, type)` checks a concept's frontmatter against its type's JSON Schema as `okforest/type-schema` does, with the same messages, each finding on the key it's about (`missing` for a key the frontmatter lacks). It's exported from `@okforest/validate`, and on its own from `@okforest/validate/frontmatter`, without the other rules, for a form that edits a concept in a browser. The rule now uses it, with the same findings as before.
- Updated dependencies [1e14415]
  - @okforest/okf@0.20.6
  - @okforest/validate@0.20.6

## 0.20.5

### Patch Changes

- 7e465f5: Diagram checks support D2 0.4: `@okforest/validate`'s optional peer `@d2lang/d2` is now `^0.4.0`, so installing the latest D2 alongside the CLI (`npx -p okforest -p @d2lang/d2 -p mermaid okforest validate .`) no longer warns about a peer it doesn't match.
- 59a600c: Each rule's documentation (`ruleDocs`) has a `title`: what it checks in a few words, such as `okf/broken-link`'s "Links point at files that exist", at most `RULE_TITLE_CHARS` (45) characters. The rule pages at okforest.ai use it in their titles.
- Updated dependencies [7e465f5]
- Updated dependencies [59a600c]
  - @okforest/okf@0.20.5
  - @okforest/validate@0.20.5

## 0.20.4

### Patch Changes

- 5bc5d78: Diagram checks support D2 0.3: `@okforest/validate`'s optional peer `@d2lang/d2` is now `^0.3.0`, so installing the latest D2 alongside the CLI (`npx -p okforest -p @d2lang/d2 -p mermaid okforest validate .`) no longer warns about a peer it doesn't match.
- Updated dependencies [5bc5d78]
  - @okforest/okf@0.20.4
  - @okforest/validate@0.20.4

## 0.20.3

### Patch Changes

- Updated dependencies [4126b0f]
  - @okforest/validate@0.20.3
  - @okforest/okf@0.20.3

## 0.20.2

### Patch Changes

- 1541c47: `okf/index-entries` now also warns when one list in an `index.md` has two entries for the same page, as an edit that adds an entry a tool also wrote leaves it. The same page under two headings (two lists), or at two anchors, isn't reported.
- Updated dependencies [1541c47]
  - @okforest/okf@0.20.2
  - @okforest/validate@0.20.2

## 0.20.1

### Patch Changes

- 7d5cd69: Diagram checks support D2 0.2: `@okforest/validate`'s optional peer `@d2lang/d2` is now `^0.2.0`, so installing the latest D2 alongside the CLI (`npx -p okforest -p @d2lang/d2 -p mermaid okforest validate .`) no longer warns about a peer it doesn't match. Its other optional peer, `mermaid`, is now `^12.4.0`.
- Updated dependencies [7d5cd69]
  - @okforest/okf@0.20.1
  - @okforest/validate@0.20.1

## 0.20.0

### Minor Changes

- 43ed1da: **`okf/draft-verified`** (warning): a concept with `status: draft` that's verified as it stands contradicts itself, since OKF calls a draft not reviewed yet. If the review approved it, mark it `stable`; if it isn't ready, it shouldn't be verified yet. Only current verifications count (on or after `generated.at`), so one from before the content last changed doesn't trip it.

### Patch Changes

- Updated dependencies [43ed1da]
  - @okforest/okf@0.20.0
  - @okforest/validate@0.20.0

## 0.19.0

### Minor Changes

- 1ae8a92: **`okforest/claude-md`** (warning): a `CLAUDE.md` in the tree is asked to become an `AGENTS.md`, the open convention that agents of every provider read, Claude Code included since [2.1.277](https://code.claude.com/docs/en/changelog#2-1-277). Where an `AGENTS.md` is already beside it, move what it says there and delete it.

### Patch Changes

- Updated dependencies [1ae8a92]
  - @okforest/okf@0.19.0
  - @okforest/validate@0.19.0

## 0.18.1

### Patch Changes

- Updated dependencies [1544910]
  - @okforest/validate@0.18.1
  - @okforest/okf@0.18.1

## 0.18.0

### Minor Changes

- f9c25ea: **Three rules for a tree's types, so they don't drift from its pages** (#64):
  
  - **`okforest/type-file-name`** (warning): a type's schema and template in `.okforest/types/` are named for it, `customer-profile.schema.json` and `customer-profile.template.md` for `Customer Profile`, as `okforest types init` names them. A file named for another type still works, since the type is read from inside it, but it misleads anyone reading the folder.
  - **`okforest/unused-type`** (info): a type no concept in the tree gives any more, once, naming its schema and template. Often left by a renamed type or a split tree; a type defined before its pages is fine, so it's only noted.
  - **`okforest/undeclared-type`** (info): in a tree with type schemas, a type its concepts give that has none, once, at its first page, with how many give it; `okforest types init` drafts the schema. A tree with no schemas, OKF's own `Attested Computation`, and a near-duplicate of another type (which `okforest/similar-type` points out) are left alone.
  
  `@okforest/okf` exports `typeSlug`, the name a type's files take, which `okforest types init` and the new rule share.

### Patch Changes

- Updated dependencies [f9c25ea]
  - @okforest/okf@0.18.0
  - @okforest/validate@0.18.0

## 0.17.0

### Minor Changes

- d9d9b07: **Under OKF 0.3, a `.md` file without frontmatter or a `type` isn't read as a concept** (§3.2), so it's skipped as OKF says: a `README.md` is no longer counted, listed, or linked to as one. Trees on 0.2, or no version, read as before.
  
  - `@okforest/okf`: such a file is an `OtherMarkdown` (`kind: "other"`), in the new `Tree.otherMarkdown`, not `Tree.concepts`; `tree.concept(id)` and `backlinks` leave it out, and a link to it names no `concept`. `buildInventory` counts only concepts.
  - **Renamed, for the three kinds of markdown file**: `ReservedFile` (`index.md` and `log.md`) is now `ReservedMarkdown`, beside `Concept` and `OtherMarkdown`. Files that don't end in `.md` are assets (§3.2), which stay paths in `Tree.files`.
  - **For tools reading a tree a file at a time**: `TreeOutline.read` can now return an `OtherMarkdown` (its return type is `Concept | ReservedMarkdown | OtherMarkdown`), when `outlineTree` is given a root `index.md` declaring 0.3 (`{ okfVersion: declaredOkfVersion(text) }`). Skip it as a concept. A link read this way still names the concept its target's path would be, since whether that file is one isn't known until it's read.
  - `@okforest/validate`: `okf/not-a-concept` reports `OtherMarkdown`s, and the other rules check only concepts, so findings are unchanged; a validation's `concepts` count leaves them out. `checkFile` and `TreeChecker.check` take an `OtherMarkdown` too.
  
  **`okf/broken-link` checks bare path fields under OKF 0.3.** A `resource`, `computation`, `executor.resource`, `attester.resource`, or `superseded_by` without a leading `/` resolves from the concept's folder in 0.3 (§6.2), where 0.2's examples wrote it from the tree's root; one that doesn't resolve is reported, and when it would from the root, the message says to add the `/`. Under 0.2 bare paths are still left alone, and a `sources[].resource` is checked only when written as a path (`/…`, `./…`, `../…`), since it may be a scope descriptor.
  
  `okforest/okf-version-current` links [Upgrade a tree to OKF 0.3](https://www.okforest.ai/docs/guides/upgrade-to-okf-0-3/), a step-by-step guide, rather than the spec's list of changes.

### Patch Changes

- Updated dependencies [d9d9b07]
  - @okforest/okf@0.17.0
  - @okforest/validate@0.17.0

## 0.16.1

### Patch Changes

- 0ee2b67: `okf/extension-key` suggests plain `x-` names (`owner` → `x-owner`) rather than `x-<producer>-<name>` (`x-acme-owner`). OKF 0.3 promises never to define a key starting with `x-`, which is what keeps a tree's own fields from colliding with a later version; the spec's producer name only keeps apart the keys of tools writing to the same files. A bundle's own fields belong to its knowledge, so they're better without a tool's name, or a company's, which would have to change with a rebrand or a merger. The rule still accepts any key starting with `x-`. The `AGENTS.md` that `okforest init` writes says to name fields this way. Its `AGENTS.md` and `README.md` link OKF's `SPEC.md` without a version, since the spec follows `main`, and say the version is `okf_version` in `okf/index.md`.
- Updated dependencies [0ee2b67]
  - @okforest/validate@0.16.1
  - @okforest/okf@0.16.1

## 0.16.0

### Minor Changes

- 538d3e7: - **`okforest/slug` accepts underscores** (lowercase letters, digits, hyphens, and underscores, starting with a letter or digit), so a concept named after something with underscores, such as a table (`n_day_active_users`), can keep its name. Its suggested fix keeps a name's own underscores (`Daily_Users` → `daily_users`).
  - The READMEs, package descriptions, and `--help` link OKF's new home, [open-knowledge-format/open-knowledge-format](https://github.com/open-knowledge-format/open-knowledge-format), and say a tree is checked by the version it declares (0.2 or 0.3). The README's rule table lists every rule, and how a `.md` file counts as a concept under each version. The `README.md` and `AGENTS.md` that `okforest init` writes link the new spec too.
  - A new tree declares OKF 0.3; `npx okforest@0.15.0 init` makes one on 0.2.
- 1158c11: `@okforest/okf` reads trees as OKF 0.3 does (#53), as the [new spec](https://github.com/open-knowledge-format/open-knowledge-format/blob/main/SPEC.md) tells consumers to read every version:
  
  - **Trust tiers count only current verifications** (§5.3): an event counts when its `at` is on or after `generated.at`, the last change to the content, so a page rewritten after a person's review isn't human-reviewed until someone confirms it again. An event without a readable `at` doesn't count (§5.2). The earlier events are kept as `Concept.verifiedBefore`. `deriveTrustTier(verified, generatedAt)` and the new `currentVerifications` do the same.
  - **A status OKF doesn't define isn't `stable`** (§5.4): `Concept.status` is `unrecognized`, and `statusValue` has it as written; absent is still `stable`. `buildInventory`'s `statuses` counts them (`okforest inventory` shows them when there are any).
  - **`superseded_by`** is read (`Concept.supersededBy`), as a path field.
  - **A `stale_after` that isn't a timestamp is never fresh** (§5.5): `isStale()` is true, rather than false.
  - **Timestamps** are RFC 3339 date-times with an offset, or dates, which are the start of that day in UTC (§5): `parseTimestamp`.
  - **Path fields** (§6.2: `resource`, `sources[].resource`, `superseded_by`, `computation`, `executor.resource`, `attester.resource`) resolve as links do, into `Concept.paths`, and those that reach a concept are edges of the bundle graph, so `backlinks` includes them (§6.4). A bundle on 0.2, or no version, may still write them from the bundle root (§12.1): `outlineTree` takes the root `index.md`'s `okf_version` to know.
  - **Files and folders whose names start with `.`** aren't part of a tree (§3.2), as `.okforest/` and `.git/` weren't: `.github/` and the like are left out too.
  - **Absent and single values** (§11.2): null and blank values are absent, one `sources` entry is a list of one, and one tag is never split at commas.
  - **Bundle metadata** (§8.1): `Tree.metadata` has the root `index.md`'s `title`, `description`, and `license` (`readBundleMetadata`).
  - **The OKF version**: `parseOkfVersion`, `okfVersionAtLeast`, and `LATEST_OKF_VERSION` (`"0.3"`).
- af18a42: The rules check each tree by the OKF version its root `index.md` declares (#53): `okf_version: "0.3"` gets OKF 0.3's rules, and `"0.2"`, or no version, keeps 0.2's, so a tree moves when it says so.
  
  - **New `okf/not-a-concept`** (warning, 0.3): a `.md` file without frontmatter or a `type` isn't a concept (§3.2), so consumers skip it; nothing else checks it as one, and a `README.md` no longer needs `ignore:`. Under 0.2, `okf/frontmatter` and `okf/type` still report these as errors.
  - **New `okf/extension-key`** (warning, 0.3): a frontmatter key OKF doesn't define is named `x-<producer>-<name>`, such as `x-acme-owner` (§4.1), so a later version can't define it differently. A type's own fields are extension keys too.
  - **New `okf/log-frontmatter`** (error, 0.3): `log.md` has no frontmatter (§9).
  - **New `okforest/okf-version-current`** (warning): a tree on an older version is told that 0.3 is current, to move when it's ready; one that declares a newer version than this validator knows is told to update okforest or okforest/validate-action.
  - **`okf/datetime`** accepts a date, the start of that day in UTC (§5), for every version, as OKF 0.3 says.
  - **`okf/status`** is a warning, not an error: a status OKF doesn't define isn't `stable`, which OKF 0.3 says to keep and warn about. Under 0.3 it also checks `superseded_by` (a path, with `status: deprecated`).
  - **`okf/actor`** accepts any `<scheme>:<id>`, such as `team:fpa`, and checks a source's `author` too (§7).
  - **`okf/attested-computation`**: under 0.3, each parameter needs a `type` (§10.2).
  - **`okf/okf-version`** asks for `"0.3"`, and no longer says other versions are checked best-effort.
  - `okforest/slug` leaves files that aren't concepts alone, under 0.3.
  - `okforest init` writes `okf_version: "0.3"`.
  - The rule docs link the new spec (open-knowledge-format/open-knowledge-format) and their examples use OKF 0.3.
  
  For tools checking a tree a file at a time: pass the root `index.md`'s version to `outlineTree` (`{ okfVersion }`), which `declaredOkfVersion(text)` reads, so the right version's rules apply. `TreeOutline.okfVersion` carries it to the rules.

### Patch Changes

- Updated dependencies [538d3e7]
- Updated dependencies [1158c11]
- Updated dependencies [db418e4]
- Updated dependencies [af18a42]
  - @okforest/validate@0.16.0
  - @okforest/okf@0.16.0

## 0.15.0

### Minor Changes

- 83318da: `okforest init` creates a repository with an empty tree, and no longer ships templates: `--template` is gone. The repository is laid out as the company template is: the bundle in `okf/` (its `index.md` declaring `okf_version: "0.2"`, `log.md`, and `.okforest/settings.yaml` with the bundle's `name`), a `README.md` with a setup checklist, an `AGENTS.md` for AI agents, a `.gitignore`, `.github/dependabot.yaml`, and `.github/workflows/ci.yaml`, which scans for secrets with Betterleaks (`.betterleaks.toml`) and validates `okf/` on every pull request. The new tree validates with no problems. The default name drops a `-knowledge` suffix from the folder's name, as it does `-okf`. The company template is now a template repository, [okforest/template-company-knowledge](https://github.com/okforest/template-company-knowledge), with 17 types, their schemas and templates, and 39 draft starter concepts: start from it with **Use this template**, or `npx giget gh:okforest/template-company-knowledge acme-knowledge`.
  
  `okforest new` gives a folder it creates an `index.md` listing the new page, and lists the folder in its parent's `index.md`: `okforest new Persona market/personas/cfo.md` writes `market/personas/index.md` and adds it to `market/index.md`.
  
  `okf/index-entries` reports an index that lists nothing only when its directory holds something to list, so a new, empty tree passes.

### Patch Changes

- Updated dependencies [83318da]
  - @okforest/validate@0.15.0
  - @okforest/okf@0.15.0

## 0.14.1

### Patch Changes

- Updated dependencies [2256774]
  - @okforest/validate@0.14.1
  - @okforest/okf@0.14.1

## 0.14.0

### Minor Changes

- f69449c: `okforest init --template company` writes a [type schema](https://www.okforest.ai/docs/types/) for each of its two types, `Organization` and `Customer Profile`, in `.okforest/types/`: the fields each can carry (a website, the year founded, and headquarters; industries, company size, regions, and the buyer's role), shown in the OKForest App and to AI assistants. None is required, and the starter concepts list them, commented out, to fill in.

### Patch Changes

- @okforest/okf@0.14.0
  - @okforest/validate@0.14.0

## 0.13.0

### Minor Changes

- 93d2db6: Type templates (#41): a type can have a starter page beside its schema,
  `.okforest/types/<type>.template.md`, like GitHub's issue templates. It's
  what a new concept of the type starts as: its front matter in its own order,
  its body, and guidance in HTML comments. `okforest new <type> <file>` creates
  a concept from it, with the `--title` and `--description` given put in place
  and every other byte of the template kept, lists it in its folder's
  `index.md`, and shows what's left to fill in. The new
  `okforest/type-template` rule checks that a template names its `type`, and
  that a type has one template. `@okforest/okf` reads templates into
  `Tree.templates` and `TreeOutline.templates` (`readTypeTemplate`;
  `isTypeFilePath` covers the files `outlineTree` needs the text of), and
  `startPage` writes a new concept from a template, for other tools to share.

### Patch Changes

- Updated dependencies [93d2db6]
  - @okforest/okf@0.13.0
  - @okforest/validate@0.13.0

## 0.12.0

### Minor Changes

- 68b8653: Two warnings for types and tags written two ways (#38).
  `okforest/similar-type` reports a concept whose `type` nearly matches another
  the tree uses: another case or punctuation (`metric`, `Product_Summary`), a
  plural (`Metrics`), or a small misspelling (`Metrc`). Such a concept is a
  different type to OKF, so filters and its type's schema miss it. The rule
  suggests the type most likely meant: the one with a schema in
  `.okforest/types/`, then the one more concepts use, then the one written as
  OKF's examples write types. `okforest/similar-tag` does the same for tags,
  preferring lowercase with hyphens. Both use the near-duplicates
  `okforest inventory` lists, which now count two letters swapped as one edit
  (`Metirc` and `Metric`), and no longer pair values whose numbers differ
  (`q1-goals` and `q2-goals`).

### Patch Changes

- Updated dependencies [68b8653]
  - @okforest/okf@0.12.0
  - @okforest/validate@0.12.0

## 0.11.0

### Minor Changes

- 5940dd4: `.okforest/settings.yaml` gains `diagrams`, how OKForest draws a tree's
  diagrams, with a section per diagram language. Its first setting is
  `diagrams.mermaid.renderer`: `mermaid` (the default) or `pele`, which has
  OKForest draw the tree's Mermaid diagrams with Pele (https://pele.run), a
  Mermaid renderer of its own, instead of Mermaid. `@okforest/okf` reads it into
  `TreeSettings.diagrams` (only a value it knows, listed in `MERMAID_RENDERERS`);
  `okforest/settings` reports a `diagrams` section that isn't a mapping and a
  renderer it doesn't know, and `okforest/settings-keys` now checks the keys
  within sections too (`diagrams.mermaid.rendrer`: did you mean `renderer`?).
  The settings JSON Schema has `diagrams` as well.
  
  Findings now point where a key is written when it's reached through a YAML
  alias (`diagrams: *shared` points into its anchor) or read as a number
  (`2026:`), rather than at the file's first line.

### Patch Changes

- Updated dependencies [5940dd4]
  - @okforest/okf@0.11.0
  - @okforest/validate@0.11.0

## 0.10.0

### Minor Changes

- e8f4df7: A new rule, `okf/index-scope` (a warning): an `index.md` lists its own
  directory's contents (OKF §8), so each entry points within the directory
  (into a subdirectory is fine, as a root index often lists pages deeper
  down). An entry pointing elsewhere, as moving a page can leave behind,
  belongs in that page's own directory's index, or in a concept as a link.

### Patch Changes

- Updated dependencies [e8f4df7]
  - @okforest/okf@0.10.0
  - @okforest/validate@0.10.0

## 0.9.0

### Minor Changes

- 8577156: `okforest types init` drafts a JSON Schema for each type in use that has
  none, at `.okforest/types/<type>.schema.json`: each field the type's
  concepts use beyond OKF's, typed by its values, with a format (date,
  date-time, email, URI), allowed values (a few short ones that repeat), or
  `required` (fields every concept has, from two concepts up) where every
  concept agrees. Each field's draft is kept only if every value matches it,
  so the concepts it's drafted from all match the schema. It never overwrites
  a file; `--type` limits it to some types, and `--dry-run` prints the
  drafts. `draftTypeSchema` in `@okforest/validate` does the drafting, and
  `OKF_FIELDS` in `@okforest/okf` lists the frontmatter fields OKF defines,
  which drafts and the `okforest/type-schema` rule leave to the `okf/*`
  rules.

### Patch Changes

- Updated dependencies [8577156]
  - @okforest/okf@0.9.0
  - @okforest/validate@0.9.0

## 0.8.0

### Patch Changes

- Updated dependencies [0dc0877]
  - @okforest/okf@0.8.0
  - @okforest/validate@0.8.0

## 0.7.0

### Patch Changes

- Updated dependencies [50d62a9]
  - @okforest/okf@0.7.0
  - @okforest/validate@0.7.0

## 0.6.2

### Patch Changes

- 7b638dc: The README says how to install the CLI (globally, or as a development
  dependency) besides running it with `npx`, and lists `okforest rule`.
- @okforest/okf@0.6.2
  - @okforest/validate@0.6.2

## 0.6.1

### Patch Changes

- b422365: `okforest init` writes its workflow as `.github/workflows/okforest-validate.yaml`,
  with YAML's preferred extension (GitHub reads either).
- @okforest/okf@0.6.1
  - @okforest/validate@0.6.1

## 0.6.0

### Minor Changes

- 4ad2984: `okforest rule <rule>` explains a rule in the terminal: why it exists, an
  example that breaks it, what `okforest validate` reports for it, and the
  fix. With no rule it lists every rule; `--format json` gives the same as
  data, for tools and coding agents. `okforest validate`'s text output now
  points to it.

### Patch Changes

- Updated dependencies [088ceeb]
  - @okforest/validate@0.6.0
  - @okforest/okf@0.6.0

## 0.5.0

### Minor Changes

- 7384f97: OKForest's settings move to `.okforest/settings.yaml`, and every setting is optional: `name` (up to 100 characters), `description` (up to 4,000), and `ignore`. `.okforest/tree.yaml` is no longer read: `tree` becomes `name`, and `title`, `owner`, `backup_owner`, `stewards`, `sensitivity_default`, and `standards` are no longer settings. The rules are renamed `okforest/settings` and `okforest/settings-keys`, and the JSON Schema is now `@okforest/validate/settings.schema.json` (www.okforest.ai/schemas/settings.schema.json).
  
  Every markdown file is now a concept except `index.md`, `log.md`, and files under `.okforest/` and `.git/`, as OKF says: `README.md` and the other repository files, `.github/`, and `node_modules/` are no longer left out by default. List the ones that are not concepts under `ignore`; the CLI doesn't read the text of ignored files. `okforest init` writes `ignore: [README.md]`, and takes `--name` in place of `--owner`, `--tree`, and `--title`.
  
  A breaking change released as a minor version: OKForest is pre-launch.

### Patch Changes

- Updated dependencies [7384f97]
  - @okforest/okf@0.5.0
  - @okforest/validate@0.5.0

## 0.4.0

### Minor Changes

- 1fe2f5c: `.okforest/tree.yaml` gets a JSON Schema and stricter checks. `okforest/tree-yaml` now reports a `.okforest/tree.yml` file, which was silently ignored (only `.yaml` is read). The new `okforest/tree-yaml-keys` rule (warning) reports settings OKForest doesn't know, such as a misspelled key, suggesting the likely one. `@okforest/validate` ships the schema as `@okforest/validate/tree.schema.json` (also at https://www.okforest.ai/schemas/tree.schema.json) and exports `TREE_SETTINGS_KEYS`; `@okforest/okf` exports `editDistance`. `okforest init` starts `tree.yaml` with the schema comment that editors read.

### Patch Changes

- @okforest/okf@0.4.0
  - @okforest/validate@0.4.0

## 0.3.0

### Minor Changes

- 4c05ffc: Findings link to their rule's documentation: `okforest validate` ends its text output with a "Rule docs" list (each rule that reported something, with its page at `https://www.okforest.ai/docs/rules/<rule id>/`), and each finding in the JSON report carries `docs`, that URL. `@okforest/validate` exports `ruleUrl()` and `RULE_DOCS_URL`. The report's schema version stays 1: the field is new, not changed.

### Patch Changes

- @okforest/okf@0.3.0
  - @okforest/validate@0.3.0

## 0.2.2

### Patch Changes

- cca6829: No code changes. Releases now publish only after the tests pass on Linux, macOS, and Windows, and they publish the build CI tested.
- @okforest/okf@0.2.2
  - @okforest/validate@0.2.2

## 0.2.1

### Patch Changes

- d555606: `okforest init`: the company template's GitHub workflow now uses the OKForest Validate action (`okforest/validate-action@v1`) instead of `npx okforest`, so new trees get annotations on pull requests, a job summary, and D2 and Mermaid diagram checks with nothing to install.
- @okforest/okf@0.2.1
  - @okforest/validate@0.2.1

## 0.2.0

### Patch Changes

- 696084a: `@okforest/validate`: add a `diagrams` option to load the D2 and Mermaid engines from somewhere other than the optional peers (each loader returns the module, or `{ unavailable: "<reason>" }` to report those diagrams as not checked), and `toReport()`, the versioned JSON report that `okforest validate --format json` prints. `okforest`: the JSON report now comes from `toReport()` (same output), and the help links to the GitHub README instead of okforest.ai/docs, which is not live yet.
- Updated dependencies [696084a]
  - @okforest/validate@0.2.0
  - @okforest/okf@0.2.0

## 0.1.0

### Minor Changes

- 634105a: Initial release: `@okforest/okf` reads OKF v0.2 trees into a model (concepts, links, backlinks, trust tiers, staleness, and the metadata inventory); `@okforest/validate` checks them with 27 rules (OKF v0.2 conformance, field shapes, links, OKForest conventions, and optional D2 and Mermaid syntax checks); the `okforest` CLI adds `validate`, `inventory`, and `init --template company`.

### Patch Changes

- Updated dependencies [634105a]
  - @okforest/okf@0.1.0
  - @okforest/validate@0.1.0
