---
"@okforest/okf": patch
"@okforest/validate": patch
"okforest": patch
---

Files that crashed OKForest, or took it seconds to read, no longer do:

- Front matter or settings with an alias YAML can't read, such as `title: *Important*` or a few lines of aliases that expand to millions of values, crashed every command. It's an error now, where it's written.
- A `status` or `stale_after` that's a mapping with a `toString` key crashed every command.
- `okforest/type-schema` reports a `$ref` whose path runs back through itself, a `$ref` to something the schema doesn't hold (`#/toString`), and a schema too deep to check. The first and last crashed it. It also finds `$anchor`s faster in a schema that refers to them thousands of times.
- Markdown nested thousands deep no longer crashes the parser.
- `okforest/placeholder` reads a long line in time proportional to its length. A tag with 2,500 spaces took 3 seconds. It and `okforest/wikilink` also find where each one is faster in a long paragraph with thousands.
- `okforest inventory` and the rules that look for near-duplicate types and tags compare long or numerous ones faster. Two tags of 20,000 characters took 5 seconds.
- `okforest new` refuses a path on another Windows drive (`C:/notes.md`), and any file or folder whose name starts with a dot, which OKF leaves out of the tree.
