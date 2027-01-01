---
"@okforest/okf": minor
"@okforest/validate": minor
"okforest": minor
---

A tree can change the rules it's checked by, with `rules` in `.okforest/settings.yaml`:

```yaml
rules:
  okforest/similar-tag: off
  okforest/placeholder: error
  okf/broken-link:
    allow:
      - "../../apps/**"
```

- Each rule can be `off`, `info`, `warning`, or `error`. What OKF requires is always an error, and the two rules that check the settings can't be off.
- `okf/broken-link` takes `allow`: globs for links that are broken on purpose, matched against the link.
- A mistake in `rules` is reported, with the nearest match, and that entry is ignored.
- `okforest validate` ends with how many rules the tree relaxes. `--format json` and `ValidationResult` list every rule it changes, in `adjusted`.

In `@okforest/validate`, `validate` and `treeChecker` read the setting from the tree. A caller's own `severity` comes before it.

`globMatcher`, new in `@okforest/okf`, replaces `globToRegExp`, which is removed (`globMatcher(glob)(path)` instead of `globToRegExp(glob).test(path)`): some globs made a regular expression that took exponential time. `ignore` uses it too, so a settings file can't hang validation. A YAML value that contains itself no longer crashes it either.

`okf/broken-link` now reads a path in the front matter as it reads a link: `resource: my%20file.md` finds `my file.md`.
