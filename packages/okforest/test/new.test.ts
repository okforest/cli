import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { run } from "./helpers.js"

let work: string
beforeEach(async () => {
  work = await mkdtemp(join(tmpdir(), "okforest-new-"))
})
afterEach(() => rm(work, { recursive: true, force: true }))

const write = async (path: string, text: string) => {
  await mkdir(join(work, path, ".."), { recursive: true })
  await writeFile(join(work, path), text)
}
const read = (path: string) => readFile(join(work, path), "utf8")

const TEMPLATE = `---
type: Metric
title:
status: draft
owner:      # who answers for it
tags: [metric]
---

<!-- What is counted, and over what period. -->

# Definition
`

/** A tree with a metrics folder, its index, and a Metric template. */
async function metrics() {
  await write(
    "index.md",
    '---\nokf_version: "0.3"\n---\n\n# Acme\n\n* [Metrics](metrics/index.md)\n',
  )
  await write("metrics/index.md", "# Metrics\n")
  await write(".okforest/types/metric.template.md", TEMPLATE)
}

describe("okforest new", () => {
  it("checks the page by the tree's own rules, and says what they relax", async () => {
    await metrics()
    const add = (path: string) => run(["new", "Metric", path, "--root", work])
    expect((await add("metrics/Monthly_Churn.md")).stdout).toContain("okforest/slug")
    await write(".okforest/settings.yaml", "rules:\n  okforest/slug: off\n  okf/title: info\n")
    const { stdout } = await add("metrics/Yearly_Churn.md")
    expect(stdout).not.toContain("okforest/slug")
    expect(stdout).toContain("2 rules relaxed in .okforest/settings.yaml (1 off, 1 lowered)")
  })

  it("compares the page's type with those of the tree's other pages", async () => {
    await metrics()
    await write("metrics/a.md", "---\ntype: Scorecard\n---\n")
    await write("metrics/b.md", "---\ntype: Scorecard\n---\n")
    const { stdout } = await run(["new", "Scorecrad", "metrics/c.md", "--root", work])
    expect(stdout).toContain("did you mean `Scorecard`?")
  })

  it("starts the page from its type's template, as written, and lists it", async () => {
    await metrics()
    const { code, stdout } = await run(
      [
        "new",
        "Metric",
        "metrics/churn.md",
        "--title",
        "Monthly churn",
        "--description",
        "Customers who cancel in a month.",
      ],
      { cwd: work },
    )
    expect(code).toBe(0)
    expect(await read("metrics/churn.md")).toBe(
      TEMPLATE.replace(
        "title:\n",
        "title: Monthly churn\ndescription: Customers who cancel in a month.\n",
      ),
    )
    expect(await read("metrics/index.md")).toBe(
      "# Metrics\n* [Monthly churn](churn.md) - Customers who cancel in a month.\n",
    )
    expect(stdout).toMatch(
      /^Created metrics\/churn\.md from \.okforest\/types\/metric\.template\.md, listed in metrics\/index\.md\.\n/,
    )
  })

  it("writes just the type, title, and description for a type without a template", async () => {
    await metrics()
    const { code, stdout } = await run(
      ["new", "Policy", "policies/refunds.md", "--title", "Refunds"],
      {
        cwd: work,
      },
    )
    expect(code).toBe(0)
    expect(await read("policies/refunds.md")).toBe("---\ntype: Policy\ntitle: Refunds\n---\n\n")
    expect(stdout).toContain(
      "Created policies/refunds.md (Policy has no template in .okforest/types/),",
    )
  })

  it("shows what's left to fill in on the new page", async () => {
    await metrics()
    await write(
      ".okforest/types/metric.schema.json",
      JSON.stringify({
        title: "Metric",
        type: "object",
        properties: { owner: { type: "string" } },
        required: ["owner"],
      }),
    )
    const { stdout } = await run(
      ["new", "Metric", "metrics/churn.md", "--title", "Monthly churn"],
      {
        cwd: work,
      },
    )
    expect(stdout).toContain("metrics/churn.md")
    expect(stdout).toContain("`owner` must be a string (got null).")
    expect(stdout).toContain("okforest/type-schema")
  })

  it("uses the tree at --root", async () => {
    await metrics()
    const { code } = await run(["new", "Metric", "metrics/arr.md", "--root", work], {
      cwd: tmpdir(),
    })
    expect(code).toBe(0)
    expect(await read("metrics/arr.md")).toBe(TEMPLATE)
    expect(await read("metrics/index.md")).toBe("# Metrics\n* [arr](arr.md)\n")
  })

  it("warns when the folder may not be a tree's root", async () => {
    const { code, stderr } = await run(["new", "Note", "a.md"], { cwd: work })
    expect(code).toBe(0)
    expect(stderr).toBe(
      `okforest: warning: ${work} may not be a tree's root: it has no index.md or .okforest folder. ` +
        "If the tree is elsewhere, delete `a.md` and run this again with `--root <path>`.\n",
    )
  })

  it("doesn't take an okf/ it just made for the tree that was meant", async () => {
    const { stderr } = await run(["new", "Note", "okf/a.md"], { cwd: work })
    expect(stderr).toContain("If the tree is elsewhere, delete `okf` and run this again")
  })

  it("suggests the tree in okf/ from the root of a repository init made", async () => {
    await run(["init", "."], { cwd: work })
    const { stderr } = await run(["new", "Note", "a.md"], { cwd: work })
    expect(stderr).toContain(
      "If you meant the tree in `okf`, delete `a.md` and run this again with `--root okf`.",
    )
  })

  it("suggests the tree in okf/, and says what to undo from the current directory", async () => {
    await write("my repo/okf/index.md", "# Acme\n")
    const root = ["--root", "my repo"]
    const first = await run(["new", "Note", "notes/2027/a.md", ...root], { cwd: work })
    const inside = join("my repo", "okf")
    expect(first.stderr).toContain(
      `If you meant the tree in \`${inside}\`, delete \`${join("my repo", "notes")}\` ` +
        `and run this again with \`--root "${inside}"\`.`,
    )
    // The folder is there now, with an index that lists the next page.
    const second = await run(["new", "Note", "notes/b.md", ...root], { cwd: work })
    expect(second.stderr).toContain(
      `delete \`${join("my repo", "notes/b.md")}\`, take its entry out of ` +
        `\`${join("my repo", "notes/index.md")}\`, and run this again`,
    )
  })

  it("doesn't warn in a tree's root, with an index.md or only a .okforest folder", async () => {
    await write("okf/index.md", "# Acme\n")
    await write("bare/.okforest/settings.yaml", "name: Acme\n")
    for (const root of ["okf", "bare"]) {
      const { stderr } = await run(["new", "Note", "a.md", "--root", root], { cwd: work })
      expect(stderr).toBe("")
    }
  })

  it("lists a page at the root in the root index, and shows that index's findings too", async () => {
    await write("index.md", "# Acme")
    const { stdout } = await run(["new", "Note", "faq.md", "--title", "FAQ [draft]"], { cwd: work })
    expect(await read("index.md")).toBe("# Acme\n* [FAQ \\[draft\\]](faq.md)\n")
    expect(stdout).toContain("listed in index.md")
    expect(stdout).toContain("okf/okf-version")
  })

  it("leaves a folder that has no index alone", async () => {
    await write("index.md", '---\nokf_version: "0.3"\n---\n# Acme\n')
    await mkdir(join(work, "notes"))
    const { stdout } = await run(["new", "Note", "notes/a.md"], { cwd: work })
    expect(await read("notes/a.md")).toBe("---\ntype: Note\n---\n\n")
    expect(stdout).toMatch(
      /^Created notes\/a\.md \(Note has no template in \.okforest\/types\/\)\.\n/,
    )
    expect(await read("index.md")).toBe('---\nokf_version: "0.3"\n---\n# Acme\n')
  })

  it("gives each folder it creates an index, listed in its parent's", async () => {
    await metrics()
    const persona = await run(
      [
        "new",
        "Persona",
        "metrics/buyer-personas/cfo.md",
        "--title",
        "CFO",
        "--description",
        "Signs.",
      ],
      { cwd: work },
    )
    expect(persona.code).toBe(0)
    expect(await read("metrics/buyer-personas/index.md")).toBe(
      "# Buyer personas\n\n* [CFO](cfo.md) - Signs.\n",
    )
    expect(await read("metrics/index.md")).toBe(
      "# Metrics\n* [Buyer personas](buyer-personas/index.md)\n",
    )
    expect(persona.stdout).toMatch(
      /^Created metrics\/buyer-personas\/cfo\.md \(Persona has no template in \.okforest\/types\/\), with metrics\/buyer-personas\/index\.md, listed in metrics\/index\.md\.\n/,
    )
    // Two folders at once, under the root.
    const budget = await run(["new", "Budget", "finance/budgets/2027.md"], { cwd: work })
    expect(await read("finance/budgets/index.md")).toBe("# Budgets\n\n* [2027](2027.md)\n")
    expect(await read("finance/index.md")).toBe("# Finance\n\n* [Budgets](budgets/index.md)\n")
    expect(await read("index.md")).toMatch(/\* \[Finance\]\(finance\/index\.md\)\n$/)
    expect(budget.stdout).toContain(
      "with finance/index.md and finance/budgets/index.md, listed in index.md.",
    )
    // The indexes it wrote have no findings of their own.
    expect(budget.stdout).not.toMatch(/index\.md\n {2}\d/)
    expect((await run(["validate", "."], { cwd: work })).stdout).not.toContain("okf/index")
  })

  it.each([
    [["new"], "Give a type and a file"],
    [["new", "Metric"], "Give a type and a file"],
    [["new", "Metric", "a.md", "b.md"], "Give a type and a file"],
    [["new", " ", "a.md"], "The type can't be blank."],
    [["new", "Metric", "churn.txt"], "isn't a markdown file in the tree"],
    [["new", "Metric", "../churn.md"], "isn't a markdown file in the tree"],
    [["new", "Metric", "metrics/index.md"], "index.md is OKF's, not a concept"],
    [["new", "Metric", "C:/churn.md"], "isn't a markdown file in the tree"],
    [["new", "Metric", "c:\\churn.md"], "isn't a markdown file in the tree"],
    [["new", "Metric", "C:/../churn.md"], "isn't a markdown file in the tree"],
    [["new", "Metric", "x/../C:churn.md"], "isn't a markdown file in the tree"],
    [["new", "Metric", ".okforest/types/x.md"], "names start with a dot"],
    [["new", "Metric", "metrics/.github/x.md"], "names start with a dot"],
    [["new", "Metric", "metrics/.churn.md"], "names start with a dot"],
    [["new", "Metric", ".md"], "names start with a dot"],
    [["new", "Metric", "metrics/index.md".replace("index", "existing")], "exists already"],
  ])("refuses %j", async (args, message) => {
    await metrics()
    await write("metrics/existing.md", "---\ntype: Metric\n---\n")
    const { code, stderr } = await run(args, { cwd: work })
    expect(code).toBe(2)
    expect(stderr).toContain(message)
  })

  it("writes an index entry that holds, whatever's in the title, description, or path", async () => {
    await write("index.md", '---\nokf_version: "0.3"\n---\n\n# T\n\n')
    const made = await run(
      [
        "new",
        "Note",
        "q1 (draft)/50% [a] #1.md",
        "--title",
        "A\nB \\",
        "--description",
        "One.\n\n# Two",
      ],
      { cwd: work },
    )
    expect(made.stdout).not.toContain("okf/")
    expect(await read("index.md")).toMatch(
      /\n\* \[Q1 \(draft\)\]\(q1%20%28draft%29\/index\.md\)\n$/,
    )
    expect(await read("q1 (draft)/index.md")).toBe(
      "# Q1 (draft)\n\n* [A B \\\\](50%25%20[a]%20%231.md) - One. # Two\n",
    )
    await run(["new", "Note", " .md"], { cwd: work })
    expect(await read("index.md")).toMatch(/\* \[\.md\]\(%20\.md\)\n$/)
    await run(["new", "Note", "___/c.md"], { cwd: work })
    expect(await read("___/index.md")).toBe("# ___\n\n* [c](c.md)\n")
    await run(["new", "Note", "b.md", "--title", " \n"], { cwd: work })
    expect(await read("index.md")).toMatch(/\* \[b\]\(b\.md\)\n$/)
  })

  it("explains itself", async () => {
    const { code, stdout } = await run(["new", "--help"])
    expect(code).toBe(0)
    expect(stdout).toContain("Usage: okforest new <type> <file>")
  })
})
