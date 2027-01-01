import { parseTree } from "@okforest/okf"
import { indexEntry, oneLine } from "../src/index-entry.js"

/** The links an index.md with this entry has, as the tree reads them. */
const linksIn = (entry: string, path: string) =>
  parseTree([
    { path: "index.md", text: `# T\n\n${entry}\n` },
    { path, text: "---\ntype: Note\n---\n" },
  ]).links.map((link) => [link.resolved, link.exists])

describe("indexEntry", () => {
  it.each([
    "plain.md",
    "q1 (draft)/a b.md",
    "50% off #1?.md",
    "a:b.md",
    "a&amp;b/c&copy;d.md",
    "<a>.md",
    "[a].md",
    "a\u0001b.md",
    "a\n\nb.md",
    "r\u00e9sum\u00e9 \u{1f332}.md",
    "a\u00a0b.md",
  ])("links to a file whatever its name: %j", (path) => {
    expect(linksIn(indexEntry("A", path), path)).toEqual([[path, true]])
  })

  it.each(["a]b[c", "ends in \\", "See <https://a.example>", "Call `f[0]`", "&copy; and AT&T"])(
    "keeps one link, whatever its label: %s",
    (label) => {
      expect(linksIn(indexEntry(label, "a.md", "One."), "a.md")).toEqual([["a.md", true]])
    },
  )

  it("escapes only what it must", () => {
    expect(indexEntry("AT&T (US): 50%", "a.md", "One.")).toBe("* [AT&T (US): 50%](a.md) - One.")
    expect(indexEntry("[&copy;] `x` <y>", "a.md")).toBe("* [\\[\\&copy;\\] \\`x\\` \\<y>](a.md)")
    expect(oneLine(" a\n\n b\t")).toBe("a b")
  })
})
