---
"@okforest/validate": patch
"okforest": patch
---

A type schema with a doubled `$ref` / `allOf` chain no longer hangs or exhausts memory during frontmatter validation (#131):

- `checkFrontmatter()` and `okforest/type-schema` now cap subschema evaluation at 100,000 steps per concept and report an error on the concept when exceeded (unusually large frontmatter values requiring more than 100,000 subschema checks also hit this cap; per-step work such as `uniqueItems` on very long lists is not counted per pair).
- Filtering nested `anyOf`/`oneOf`/`not` errors is now linear in the number of errors rather than quadratic.
- Frontmatter validation caps output at 500 findings per concept (with a summary of omitted findings) and truncates `enum` messages after 20 values so repeated large-`enum` failures stay small in memory and output.
