---
"@okforest/okf": patch
"@okforest/validate": patch
"okforest": patch
---

`checkFrontmatter(schema, frontmatter, type)` checks a concept's frontmatter against its type's JSON Schema as `okforest/type-schema` does, with the same messages, each finding on the key it's about (`missing` for a key the frontmatter lacks). It's exported from `@okforest/validate`, and on its own from `@okforest/validate/frontmatter`, without the other rules, for a form that edits a concept in a browser. The rule now uses it, with the same findings as before.
