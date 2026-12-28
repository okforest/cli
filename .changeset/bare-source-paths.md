---
"@okforest/okf": patch
"@okforest/validate": patch
"okforest": patch
---

In an OKF 0.3 tree, `okf/broken-link` now reports a `sources[].resource` path written from the tree's root without its leading `/`, such as `policies/refunds.md` in a concept in another folder, as it already did for `resource` and the other path fields. OKF 0.3 resolves such a path from the concept's folder, so it's easy to miss when moving a tree from 0.2. A source may describe a scope instead of giving a path, so a bare value that names no file from the tree's root is still left alone.
