import { concept, lines, only, validateFiles } from "./helpers.js"

const d2 = (source: string) => `\`\`\`d2\n${source}\n\`\`\``
const mermaid = (source: string) => `\`\`\`mermaid\n${source}\n\`\`\``

describe("diagram rules with the optional peers installed", () => {
  it("does nothing, and loads nothing, without diagram blocks", async () => {
    const result = await validateFiles({ "a.md": concept("", "```sql\nSELECT 1\n```") })
    expect(result.findings.filter((f) => f.ruleId.startsWith("okforest/d"))).toEqual([])
  })

  it("matches the language case-insensitively and checks index.md too", async () => {
    expect(
      await only("okforest/d2-syntax", { "index.md": "# A\n\n```D2\na -> {\n```\n" }),
    ).toHaveLength(2)
  })

  it("keeps end-of-input errors inside the block", async () => {
    expect(
      await only("okforest/mermaid-syntax", { "a.md": concept("", mermaid("graph TD\n  A -->")) }),
    ).toEqual([
      "a.md:9:8 error okforest/mermaid-syntax Mermaid syntax error: Expected a node id, got the end of the text.",
    ])
  })

  it("reports an unknown Mermaid diagram type without a line", async () => {
    expect(
      await only("okforest/mermaid-syntax", { "a.md": concept("", mermaid("notADiagram\n  A")) }),
    ).toEqual([
      expect.stringMatching(/^a\.md:8:1 error okforest\/mermaid-syntax Mermaid syntax error: .+/),
    ])
  })

  it("checks every Mermaid diagram type, pie charts and git graphs too", async () => {
    const body = [
      mermaid('pie title Pets\n  "Dogs" : 3'),
      mermaid("gitGraph\n  commit\n  branch dev\n  commit"),
      mermaid('pie title Pets\n  "Cats" 2'),
    ].join("\n\n")
    const result = await validateFiles({ "a.md": concept("", body) })
    expect(lines(result.findings.filter((f) => f.ruleId.startsWith("okforest/")))).toEqual([
      'a.md:21:10 error okforest/mermaid-syntax Mermaid syntax error: Expected `:` and a value, got `2`; write a section as `"label" : value`, e.g. `"Dogs" : 42`.',
    ])
  })

  it("checks D2 as D2 v0.12 reads it", async () => {
    const body = [
      d2("Orders.place.shape: port\nStore -> Orders.place"),
      d2("a -> b\n(a -> b)[0] -> c"),
      d2("layout -> b"),
    ].join("\n\n")
    expect(await only("okforest/d2-syntax", { "a.md": concept("", body) })).toEqual([
      expect.stringMatching(
        /^a\.md:18:1 error okforest\/d2-syntax D2 syntax error: reserved keywords are prohibited in edges/,
      ),
    ])
  })

  it("passes valid D2 and Mermaid", async () => {
    const body = `${d2("a -> b: label")}\n\n${mermaid("sequenceDiagram\n  A->>B: hi")}`
    const result = await validateFiles({ "a.md": concept("", body) })
    expect(
      result.findings.filter(
        (f) => f.ruleId.startsWith("okforest/d") || f.ruleId.startsWith("okforest/m"),
      ),
    ).toEqual([])
  })
})
