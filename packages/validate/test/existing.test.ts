import { type Finding, markExisting, toReport } from "../src/index.js"
import { concept, validateFiles } from "./helpers.js"

type Files = Record<string, string>

/** What the rules find on `after`, a line each, as the change from `before`
 * brings it (`new`) or finds it (`old`). */
const changed = async (before: Files, after: Files, renamed?: ReadonlyMap<string, string>) =>
  markExisting(
    (await validateFiles(after)).findings,
    (await validateFiles(before)).findings,
    renamed,
  ).map((f) => `${f.existing ? "old" : "new"} ${f.file} ${f.ruleId}`)

const index = '---\nokf_version: "0.3"\n---\n\n# Acme\n\n* [A](a.md)\n'
const broken = concept("", "[Gone](gone.md)")

describe("markExisting", () => {
  it("knows a finding an edit moved, and a new one beside it", async () => {
    const before = { "index.md": index, "a.md": broken }
    expect(await changed(before, before)).toEqual(["old a.md okf/broken-link"])
    const moved = concept("", "A new first paragraph.\n\n[Gone](gone.md)")
    expect(await changed(before, { ...before, "a.md": moved })).toEqual([
      "old a.md okf/broken-link",
    ])
    const more = concept("", "[Lost](lost.md)\n\n[Gone](gone.md)")
    expect(await changed(before, { ...before, "a.md": more })).toEqual([
      "new a.md okf/broken-link",
      "old a.md okf/broken-link",
    ])
  })

  it("counts findings that are alike: of two where there was one, one is new", async () => {
    const before = { "index.md": index, "a.md": broken }
    const twice = concept("", "[Gone](gone.md)\n\n[Gone again](gone.md)")
    expect(await changed(before, { ...before, "a.md": twice })).toEqual([
      "old a.md okf/broken-link",
      "new a.md okf/broken-link",
    ])
  })

  it("finds what a change breaks in a file it doesn't edit", async () => {
    const before = { "index.md": index, "a.md": concept("", "[B](b.md)"), "b.md": concept() }
    const { "b.md": _, ...after } = before
    expect(await changed(before, after)).toEqual(["new a.md okf/broken-link"])
  })

  it("compares a renamed file with its old path", async () => {
    const before = { "index.md": "# Acme\n\n* [A](a.md)\n", "b.md": broken }
    const after = { "index.md": "# Acme\n\n* [A](a.md)\n", "c.md": broken }
    const links = (found: string[]) => found.filter((line) => line.includes("c.md okf/broken-link"))
    expect(links(await changed(before, after))).toEqual(["new c.md okf/broken-link"])
    expect(links(await changed(before, after, new Map([["c.md", "b.md"]])))).toEqual([
      "old c.md okf/broken-link",
    ])
  })

  it("finds everything on a new file new, though a renamed one was there", async () => {
    const before = { "index.md": index, "a.md": broken }
    const after = { "index.md": index, "a.md": broken, "b.md": broken }
    const renamed = new Map([["b.md", "a.md"]])
    expect(await changed(before, after, renamed)).toEqual([
      "new a.md okf/broken-link",
      "old b.md okf/broken-link",
    ])
    // Two that swapped places each have the other's.
    const other = concept("", "[Lost](lost.md)")
    const swap = new Map([...renamed, ["a.md", "b.md"]])
    expect(await changed({ ...before, "b.md": other }, { ...after, "a.md": other }, swap)).toEqual([
      "old a.md okf/broken-link",
      "old b.md okf/broken-link",
    ])
  })

  it("knows a broken link in a file moved to another folder, and one the move breaks", async () => {
    const page = concept("", "[Gone](gone.md)\n\n[B](b.md)")
    const before = { "index.md": index, "a.md": concept(), "x/a.md": page, "x/b.md": concept() }
    const { "x/a.md": _, ...rest } = before
    const found = await changed(
      before,
      { ...rest, "y/a.md": page },
      new Map([["y/a.md", "x/a.md"]]),
    )
    expect(found).toEqual(["old y/a.md okf/broken-link", "new y/a.md okf/broken-link"])
  })

  it("looks past how many concepts use a type or tag, which any page changes", async () => {
    const page = (type: string) => `---\ntype: ${type}\ntitle: T\ndescription: D.\n---\n`
    const before = {
      "index.md": index,
      "a.md": page("Metrc"),
      "m.md": page("Policy"),
      ".okforest/types/metric.schema.json": '{ "title": "Metric", "type": "object" }',
    }
    // The type without a schema is reported on its first page, now another.
    const after = { ...before, "d.md": page("Metric"), "aa.md": page("Policy") }
    expect(await changed(before, after)).toEqual([
      "old a.md okforest/similar-type",
      "old aa.md okforest/undeclared-type",
    ])
    const tagged = (tag: string) => concept(`tags: [${tag}]`)
    const tags = { "index.md": index, "a.md": tagged("finace"), "b.md": tagged("finance") }
    const more = { ...tags, "c.md": tagged("finance"), "d.md": tagged("finance") }
    expect(await changed({ ...tags, "c.md": tagged("finance") }, more)).toEqual([
      "old a.md okforest/similar-tag",
    ])
  })

  it("looks past the lines and places in a list a message names", async () => {
    const twice = (above: string) => `${index.trimEnd()}\n${above}* [A again](a.md)\n`
    const entry = "* [B](b.md)\n"
    const pages = { "a.md": concept(), "b.md": concept() }
    expect(
      await changed(
        { ...pages, "index.md": twice("") },
        { ...pages, "index.md": twice("").replace("# Acme\n", "# Acme\n\nAll of it.\n") + entry },
      ),
    ).toEqual(["old index.md okf/index-entries"])

    const sources = (...at: string[]) =>
      concept(
        `sources:\n${at.map((d, i) => `  - id: s${i}\n    resource: https://acme.example/${i}\n    last_modified: ${d}`).join("\n")}`,
      )
    const good = "2026-01-01T00:00:00Z"
    const edited = (from: string, to: string, more: Files = {}) =>
      changed(
        { ...more, "index.md": index, "a.md": from },
        { ...more, "index.md": index, "a.md": to },
      )
    expect(await edited(sources("soon"), sources(good, "soon"))).toEqual(["old a.md okf/datetime"])

    // One check is a mapping, and two are a list.
    const one = concept("verified: { by: human:ada, at: soon }")
    const two = concept(
      `verified:\n  - { by: human:ada, at: soon }\n  - { by: human:bo, at: ${good} }`,
    )
    expect(await edited(one, two)).toEqual(["old a.md okf/datetime"])

    const regions = (list: string) => concept(`x-regions: [${list}]`)
    const unique = {
      ".okforest/types/note.schema.json":
        '{ "title": "Note", "type": "object", "properties": { "x-regions": { "uniqueItems": true } } }',
    }
    expect(await edited(regions("us, us"), regions("eu, us, us"), unique)).toEqual([
      "old a.md okforest/type-schema",
    ])
  })

  it("looks past a page's other sources, but not past what a page itself says", async () => {
    const cited = (...ids: string[]) =>
      concept(
        `sources:\n${ids.map((id) => `  - id: ${id}\n    resource: https://acme.example/${id}`).join("\n")}`,
        `${ids.map((id) => `One.[^${id}]`).join(" ")} Two.[^missing]\n\n[^missing]: A note.`,
      )
    const only = (found: string[]) => found.filter((line) => line.includes("footnote-source"))
    const from = { "index.md": index, "a.md": cited("s1") }
    expect(only(await changed(from, { ...from, "a.md": cited("s1", "s2") }))).toEqual([
      "old a.md okf/footnote-source",
    ])
    const holder = (text: string) => ({ "index.md": index, "a.md": concept("", `{{${text}}}`) })
    expect(await changed(holder("1 concept"), holder("2 concepts"))).toEqual([
      "new a.md okforest/placeholder",
    ])
  })

  it("leaves what it was given as it was, and says so in a report", () => {
    const found: Finding = { ruleId: "okf/type", severity: "error", message: "No.", file: "a.md" }
    const [old, added] = markExisting([found, { ...found, file: "b.md" }], [found])
    expect(found).not.toHaveProperty("existing")
    expect(added).not.toHaveProperty("existing")
    const report = toReport(
      {
        findings: [old as Finding, added as Finding],
        errors: 2,
        warnings: 0,
        infos: 0,
        concepts: 2,
        files: 2,
        adjusted: [],
        ok: false,
      },
      { tool: { name: "test", version: "1" }, path: "." },
    )
    expect(report.findings.map((f) => f.existing)).toEqual([true, undefined])
    expect(report.summary.errors).toBe(2)
  })
})
