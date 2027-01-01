---
"@okforest/okf": patch
"@okforest/validate": patch
"okforest": patch
---

Fixes from a review of the code:

- A timestamp without its seconds (`2026-06-30T14:00Z`), or without a colon in its offset (`+0000`), passed `okf/datetime` but wasn't read, so its page showed as unverified or stale. It's read now, as is a leap second. OKF 0.3 doesn't allow the shorter forms, so a 0.3 tree that has them now gets an `okf/datetime` error. Under 0.2 they're still fine.
- `okforest types init` no longer crashes when two types share a file's name (`Foo` and `foo`), or when `--type` names one twice.
- `okf/broken-link` leaves addresses such as `//cdn.acme.example/spec.pdf` in the front matter alone.
- `okforest init` says so when its path is a file, or a folder it can't read.
- `okforest new` writes an index entry that works when a title or description has line breaks, or a file or folder name has spaces or parentheses.
