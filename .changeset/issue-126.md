---
"@okforest/okf": minor
"@okforest/validate": patch
"okforest": patch
---

Large trees are faster:

- `okforest new` parses the tree once, not twice: 1.4 seconds rather than 2.6 on a tree of 2,600 concepts.
- Files are read 32 at a time rather than one by one.
- `okf/index-entries` looks through the tree's files only for an index that lists nothing. It took 1.5 seconds on a tree of 48,000 files with 9,600 indexes.
- `@okforest/okf/node` exports `readOutline`, which reads a tree's outline (its files, settings, type schemas, and templates) reading no page but the root `index.md`.
