---
"@okforest/validate": minor
"okforest": minor
---

A new rule, `okforest/human-actor`, warns when a `human:` actor looks like a group, such as `human:finance-team`. Only `human:` makes a concept human-reviewed, and it's for one person: name the person, or use `team:`, whose check counts as machine-confirmed.

It checks `generated.by`, `verified[].by`, and `sources[].author`, and guesses from the name. If it's wrong about someone, turn it off under `rules` in `.okforest/settings.yaml`.
