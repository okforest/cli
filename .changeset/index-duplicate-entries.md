---
"@okforest/okf": patch
"@okforest/validate": patch
"okforest": patch
---

`okf/index-entries` now also warns when one list in an `index.md` has two entries for the same page, as an edit that adds an entry a tool also wrote leaves it. The same page under two headings (two lists), or at two anchors, isn't reported.
