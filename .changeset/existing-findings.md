---
"@okforest/validate": minor
---

`markExisting` marks the findings a tree had before a change, so a check can fail for only what the change brings. They match by file, rule, and message, not by line, and a renamed file is compared with its old path. A finding, in a result or a JSON report, has `existing: true` when it was there already.
