---
"@okforest/validate": patch
---

`okforest/type-schema`, `checkFrontmatter`, and `draftTypeSchema` use `@cfworker/json-schema` 4.6, which follows the JSON Schema specs more closely, so a tree with type schemas may see findings change:

- The `idn-email`, `idn-hostname`, `iri`, and `iri-reference` formats are now checked. Before, any text passed. `hostname` and `date-time` are a little stricter.
- A schema is checked only by the keywords of the draft its `$schema` names (2020-12 when it names none). A list of schemas in `items` is for drafts up to 2019-09: in 2020-12, use `prefixItems`. `dependentRequired` and `minContains` need 2019-09 or later, and `const` and `if` aren't in draft 4. A draft 6 schema is checked as draft 7.
- An `$anchor` counts only where JSON Schema expects a schema, such as `$defs`, not under a key of your own.

Findings also name a field as it's written: `région` and `account owner`, rather than `r%C3%A9gion` and `account%20owner`. One its type doesn't have is reported once, not twice.
