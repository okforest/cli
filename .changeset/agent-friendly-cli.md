---
"okforest": minor
---

The CLI is easier to recover from a mistake with, for people, CI, and AI agents:

- `okforest --help` and `okforest validate --help` list the exit codes: 0 for success, 1 when `validate` finds errors, and 2 when the command couldn't run. An unforeseen failure, such as a folder it can't write to, now exits 2 as well, rather than 1.
- A mistyped command or option gets a suggestion: `okforest validate --fromat json` asks whether you meant `--format`.
- `okforest new` warns when the folder doesn't look like a tree's root (no `index.md` or `.okforest` folder), and suggests `--root okf` when there's a tree there. The main help shows `--root` too.
- Piping to a command that stops reading early, such as `okforest validate . | head -1`, no longer ends in a stack trace, and keeps the exit code.
