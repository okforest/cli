import { globMatcher, linkPath } from "../src/index.js"
import { basename, dirname, isExternal, normalize } from "../src/paths.js"

describe("paths", () => {
  it("splits and normalizes bundle-relative paths", () => {
    expect(dirname("a/b/c.md")).toBe("a/b")
    expect(dirname("c.md")).toBe("")
    expect(basename("a/b/c.md")).toBe("c.md")
    expect(normalize("a/b", "../c/./d.md")).toBe("a/c/d.md")
    expect(normalize("/a//b/")).toBe("a/b")
    expect(normalize("a", "../../x")).toBeUndefined()
  })

  it("reads the path in a link", () => {
    expect(linkPath(" ../my%20docs/a.md?plain=1#top ")).toBe("../my docs/a.md")
    expect(linkPath("a.md?x\n/../b.md")).toBe("a.md")
    expect(linkPath("100%/a.md")).toBe("100%/a.md")
    expect(linkPath("#top")).toBe("")
  })

  it("recognizes external destinations", () => {
    expect(isExternal("https://acme.example")).toBe(true)
    expect(isExternal("mailto:a@acme.example")).toBe(true)
    expect(isExternal("//cdn.acme.example")).toBe(true)
    expect(isExternal("/tables/orders.md")).toBe(false)
    expect(isExternal("orders.md")).toBe(false)
  })
})

describe("globMatcher", () => {
  const matches = (glob: string, path: string) => globMatcher(glob)(path)

  it("matches within one segment with * and ?", () => {
    expect(matches("*.md", "FOLLOWUPS.md")).toBe(true)
    expect(matches("*.md", "docs/a.md")).toBe(false)
    expect(matches("note?.md", "note1.md")).toBe(true)
    expect(matches("note?.md", "note/.md")).toBe(false)
  })

  it("crosses segments with **", () => {
    expect(matches("**/*.wip.md", "a.wip.md")).toBe(true)
    expect(matches("**/*.wip.md", "a/b/c.wip.md")).toBe(true)
    expect(matches("drafts/**", "drafts/a/b.md")).toBe(true)
  })

  it("treats a trailing slash as a directory and a leading ./ or / as the root", () => {
    expect(matches("drafts/", "drafts/x.md")).toBe(true)
    expect(matches("./FOLLOWUPS.md", "FOLLOWUPS.md")).toBe(true)
    expect(matches("/FOLLOWUPS.md", "FOLLOWUPS.md")).toBe(true)
  })

  it("takes other characters as they are", () => {
    expect(matches("a+b (1).md", "a+b (1).md")).toBe(true)
    expect(matches("a.md", "aXmd")).toBe(false)
  })

  it.each([
    ["**/a", "a", true],
    ["**/a", "b/a", true],
    ["**/a", "ba", false],
    ["a/**/b", "a/b", true],
    ["a/**/b", "a/c/d/b", true],
    ["a/**/b", "a/cb", false],
    ["a**b", "a/c/b", true],
    ["a/**", "a", false],
    ["*", "", true],
    ["?", "", false],
    ["a*", "a/b", false],
  ])("matches %s with %s: %s", (glob, path, expected) => {
    expect(matches(glob, path)).toBe(expected)
  })

  it("is quick whatever the glob", () => {
    const path = `${"a/".repeat(100)}y`
    expect(globMatcher(`${"**/".repeat(100)}x`)(path)).toBe(false)
    expect(globMatcher(`${"*a".repeat(100)}x`)("a".repeat(200))).toBe(false)
  })
})
