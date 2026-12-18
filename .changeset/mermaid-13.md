---
"@okforest/okf": minor
"@okforest/validate": minor
"okforest": minor
---

Diagram checks use Mermaid 13 (the optional `mermaid` peer is now `^13.0.0`). Mermaid 13 parses every diagram type without a browser, so pie charts, git graphs, architecture diagrams, and the rest are checked rather than reported as `okforest/diagram-unchecked`. A Mermaid syntax error is reported in Mermaid 13's words at its line and column (`Expected a node id, got the end of the text.`), and a diagram over one of Mermaid's limits, such as subgraphs nested over 100 deep, is reported as not checked.
