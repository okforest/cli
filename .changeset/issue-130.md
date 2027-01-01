---
"@okforest/validate": patch
"okforest": patch
---

A type schema's `pattern` and `patternProperties` regular expressions, and `format: "url"`, can no longer hang validation through catastrophic backtracking (#130):

- `pattern` and `patternProperties` now run through a linear-time ECMA-262 `u`-flag matcher (with lookarounds supported) instead of V8's backtracking engine. Patterns such as `^(a+)+$` and `^(a|a)*$` finish in under a millisecond on adversarial inputs, while ordinary patterns (such as `^[a-z0-9]+(?:-[a-z0-9]+)*$`) behave as before. A few edge cases on emoji and other astral characters also now match the spec rather than V8's plain `.test()` quirks.
- `usableSchemas()` and `okforest/type-schema` now report invalid `pattern` values (syntax errors or non-strings) and patterns that can't be checked in linear time (backreferences, inline flags such as `(?i:...)`, more than 100 nested groups, more than 100 lookarounds, more than 5,000 NFA states / 20,000 expansion steps per pattern, or more than 25,000 total NFA states / 100,000 total expansion steps across a schema) on the schema file at their line and column, instead of failing later against each concept. Repeated patterns in a schema memoize results per value during validation so each `(pattern, value)` pair runs once.
- Fixed exponential and quadratic backtracking in `@cfworker/json-schema`'s built-in `format: "url"` check.
