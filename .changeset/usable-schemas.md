---
"@okforest/okf": patch
"@okforest/validate": patch
"okforest": patch
---

`usableSchemas(types)` decides which of a tree's type schemas are usable, by type, and returns any problems in the others (with file, key path, and line and column), as `okforest/type-schema` does. It's exported from `@okforest/validate` and `@okforest/validate/frontmatter` alongside `checkFrontmatter`. The `okforest/type-schema` rule now uses it directly, reporting the same findings as before.
