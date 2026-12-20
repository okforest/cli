---
"@okforest/okf": minor
"@okforest/validate": minor
"okforest": minor
---

The `diagrams.mermaid.renderer` setting is gone: OKForest now always draws Mermaid diagrams with Mermaid itself. `okforest/settings` no longer checks `diagrams`, and `okforest/settings-keys` warns that it's an unknown setting, so remove it from `.okforest/settings.yaml`. `@okforest/okf` drops `TreeSettings.diagrams`, `DiagramSettings`, `MermaidRenderer`, and `MERMAID_RENDERERS`.
