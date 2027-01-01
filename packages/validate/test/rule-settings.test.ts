import { outlineTree, SETTINGS_PATH } from "@okforest/okf"
import { relaxedSummary, treeChecker, type ValidateOptions } from "../src/index.js"
import { concept, lines, NOW, validateFiles } from "./helpers.js"

const INDEX = '---\nokf_version: "0.3"\n---\n\n# Tree\n\n- [Example](a.md) - An example.\n'

/** What validating a small tree with these settings finds and adjusts. */
const withRules = (rules: string, body = "", options: ValidateOptions = {}) =>
  validateFiles(
    { [SETTINGS_PATH]: `rules:\n${rules}`, "index.md": INDEX, "a.md": concept("", body) },
    options,
  )

const found = async (rules: string, body = "") => lines((await withRules(rules, body)).findings)

describe("a tree's rules", () => {
  const PLACEHOLDER = "Hello {{name}}."

  it("turns a rule off", async () => {
    expect(await found("  okforest/slug: info\n", PLACEHOLDER)).toHaveLength(1)
    const result = await withRules("  okforest/placeholder: off\n", PLACEHOLDER)
    expect(result.findings).toEqual([])
    expect(result.adjusted).toEqual([
      { ruleId: "okforest/placeholder", defaultSeverity: "warning", severity: "off" },
    ])
  })

  it.each(["  okforest/placeholder: error\n", "  okforest/placeholder: { severity: error }\n"])(
    "raises one, which then fails the tree: %s",
    async (rules) => {
      const result = await withRules(rules, PLACEHOLDER)
      expect(result).toMatchObject({ ok: false, errors: 1, warnings: 0 })
    },
  )

  it("keeps what OKF requires an error, and says so", async () => {
    const result = await validateFiles({
      [SETTINGS_PATH]: "rules:\n  okf/type: off\n  okf/frontmatter:\n    severity: info\n",
      "a.md": "---\ntype: 7\n---\n",
    })
    expect(result.adjusted).toEqual([])
    const errors = lines(result.findings.filter((f) => f.severity === "error"))
    expect(errors).toContainEqual(expect.stringContaining("error okf/type"))
    expect(errors).toEqual(
      expect.arrayContaining([
        ".okforest/settings.yaml:2:3 error okforest/settings `okf/type` can't be `off`: OKF requires it, so it's always an error.",
        ".okforest/settings.yaml:4:5 error okforest/settings `okf/frontmatter` can't be `info`: OKF requires it, so it's always an error.",
      ]),
    )
  })

  it("keeps the rules that check the settings on", async () => {
    expect(
      await found("  okforest/settings: off\n  okforest/settings-keys: off\n  okforest/x: off\n"),
    ).toEqual([
      ".okforest/settings.yaml:2:3 error okforest/settings `okforest/settings` can't be `off`: it finds mistakes in these settings.",
      ".okforest/settings.yaml:3:3 error okforest/settings `okforest/settings-keys` can't be `off`: it finds mistakes in these settings.",
      ".okforest/settings.yaml:4:3 warning okforest/settings-keys Unknown rule `okforest/x`, ignored. The rules are listed at https://www.okforest.ai/docs/rules/.",
    ])
  })

  it.each([
    ["okforest/similar-tags", "okforest/similar-tag"],
    ["okforest/broken-link", "okf/broken-link"],
    ["slug", "okforest/slug"],
    ["okf/tilte", "okf/title"],
    ["OKFOREST/SLUG", "okforest/slug"],
  ])("suggests the nearest rule: %s", async (written, near) => {
    expect(await found(`  ${written}: off\n`)).toEqual([
      `.okforest/settings.yaml:2:3 warning okforest/settings-keys Unknown rule \`${written}\`: did you mean \`${near}\`? Unknown rules are ignored.`,
    ])
  })

  it.each([
    ["warn", " (got `warn`: did you mean `warning`?)"],
    ["eror", " (got `eror`: did you mean `error`?)"],
    ["false", " (got `false`: did you mean `off`?)"],
    ["loud", " (got `loud`)"],
    ['""', ""],
    ["OFF", " (got `OFF`: did you mean `off`?)"],
  ])("refuses an unknown severity: %s", async (written, got) => {
    const result = await withRules(`  okforest/slug: ${written}\n`)
    expect(lines(result.findings)).toEqual([
      `.okforest/settings.yaml:2:3 error okforest/settings \`okforest/slug\` must be one of \`off\`, \`info\`, \`warning\`, \`error\`${got}.`,
    ])
    expect(result.adjusted).toEqual([])
  })

  it.each([
    ["okf/type", "warn", "`okf/type` can't be `warn`: OKF requires it, so it's always an error."],
    ["okf/type", '""', "`okf/type` can't be empty: OKF requires it, so it's always an error."],
    [
      "okforest/settings",
      "false",
      "`okforest/settings` can't be `off`: it finds mistakes in these settings.",
    ],
    [
      "okforest/settings",
      "of",
      "`okforest/settings` must be one of `info`, `warning`, `error` (got `of`).",
    ],
  ])("never suggests a severity the rule can't have: %s: %s", async (id, written, message) => {
    expect(await found(`  ${id}: ${written}\n`)).toEqual([
      `.okforest/settings.yaml:2:3 error okforest/settings ${message}`,
    ])
  })

  it("reports a value that contains itself", async () => {
    expect(await found("  okforest/slug: &a\n    - *a\n")).toEqual([
      expect.stringContaining("(got `[...]`)"),
    ])
    expect(await found("  okforest/slug:\n    severity: &a\n      x: *a\n")).toEqual([
      expect.stringContaining("(got `{...}`)"),
    ])
    expect(await found("  okforest/slug: .inf\n")).toEqual([
      expect.stringContaining("(got `Infinity`)"),
    ])
  })

  it("lists a settings rule it lowers, and not an OKF error it keeps", async () => {
    const { adjusted } = await withRules("  okf/type: error\n  okforest/settings: info\n")
    expect(adjusted).toEqual([
      { ruleId: "okforest/settings", defaultSeverity: "error", severity: "info" },
    ])
  })

  it("reports rules that aren't a mapping, and options a rule doesn't take", async () => {
    expect(
      lines(
        (
          await validateFiles({
            [SETTINGS_PATH]: "rules: [okforest/slug]\n",
            "index.md": INDEX,
            "a.md": concept(),
          })
        ).findings,
      ),
    ).toEqual([
      ".okforest/settings.yaml:1:1 error okforest/settings `rules` must be a mapping of rules to severities (got a list).",
    ])
    expect(
      await found(
        "  okforest/slug: { allow: [a] }\n  okf/broken-link: { alow: [a], allow: a }\n  okf/title: { severity: info }\n  okf/description: { sevrity: info }\n",
      ),
    ).toEqual([
      ".okforest/settings.yaml:2:20 warning okforest/settings-keys Unknown option `allow` for `okforest/slug`, ignored. It takes `severity`.",
      ".okforest/settings.yaml:3:22 warning okforest/settings-keys Unknown option `alow` for `okf/broken-link`: did you mean `allow`? Unknown options are ignored.",
      ".okforest/settings.yaml:3:33 error okforest/settings `allow` must be a list of globs (got a string).",
      ".okforest/settings.yaml:5:22 warning okforest/settings-keys Unknown option `sevrity` for `okf/description`: did you mean `severity`? Unknown options are ignored.",
    ])
  })

  it("lets the caller's severity win, and doesn't call it the tree's", async () => {
    const off = await withRules("  okforest/placeholder: error\n", PLACEHOLDER, {
      severity: { "okforest/placeholder": "off" },
    })
    expect(off).toMatchObject({ findings: [], adjusted: [] })
    const on = await withRules("  okforest/placeholder: off\n", PLACEHOLDER, {
      severity: { "okforest/placeholder": "info" },
    })
    expect(on).toMatchObject({ infos: 1, adjusted: [] })
  })

  it("knows a built-in rule that this run leaves out", async () => {
    expect((await withRules("  okforest/slug: off\n", "", { rules: [] })).adjusted).toEqual([])
  })

  it("applies them a file at a time, too", async () => {
    const settings = '  okforest/slug: off\n  okf/broken-link: { allow: ["../x/**"] }\n'
    const body = "[x](../x/y.ts) [z](../z.ts)"
    const outline = outlineTree(
      ["index.md", "a.md", SETTINGS_PATH],
      `rules:\n${settings}`,
      new Map(),
      {
        okfVersion: "0.3",
      },
    )
    const checker = treeChecker(outline, { now: NOW })
    await checker.check(outline.read("a.md", concept("", body)))
    await checker.check(outline.read("index.md", INDEX))
    const result = await checker.finish()
    expect(result).toEqual(await withRules(settings, body))
    expect(result.findings).toHaveLength(1)
    expect(result.adjusted).toHaveLength(2)
  })
})

describe("okf/broken-link's allow", () => {
  const allow = (globs: string) => `  okf/broken-link: { allow: [${globs}] }\n`

  it("allows links out of the tree, and still reports the rest", async () => {
    const body =
      "[a](../../apps/api/main.ts) [b](../../apps/web/x.ts#L10) [c](../../libs/y.ts) [d](gone.md)"
    expect(await found(allow('"../../apps/**"'), body)).toEqual([
      expect.stringContaining("../../libs/y.ts"),
      expect.stringContaining("gone.md"),
    ])
  })

  it("allows links in the tree, and from any depth", async () => {
    const body = "[a](drafts/x.md) [b](./drafts/y.md) [c](../../../apps/z.ts) [d](/apps/z.ts)"
    expect(await found(allow('drafts/, "**/apps/**"'), body)).toEqual([])
  })

  it("tells a link from the tree's root from one from the page's folder", async () => {
    const body = "[a](/x/a.md) [b](x/b.md)"
    expect(await found(allow('"/x/**"'), body)).toEqual([expect.stringContaining("`x/b.md`")])
    expect(await found(allow('"x/**"'), body)).toEqual([expect.stringContaining("`/x/a.md`")])
  })

  it.each([
    "../../apps/../../secret.md",
    "../../apps/%2e%2e/%2E%2E/secret.md",
    "../../apps/..%2F../secret.md",
    "../../secret.md#../../apps/x",
    "../../secret.md?/apps/x",
  ])("doesn't let a link climb out of what's allowed: %s", async (link) => {
    expect(await found(allow('"../../apps/**"'), `[a](${link})`)).toHaveLength(1)
  })

  it("matches a link's path however it's encoded, without its query", async () => {
    const body = "[a](../My%20Docs/x.ts?plain=1#L3) [b](<../My Docs/y.ts>) [c](../100%/z.ts)"
    expect(await found(allow('"../My Docs/*.ts", "../100%/"'), body)).toEqual([])
  })

  it("matches a link to a folder above, as it's written", async () => {
    const body = "[a](../..) [b](../../apps/..) [c](../../apps/x/..)"
    expect(await found(allow('"../.."'), body)).toEqual([expect.stringContaining("apps/x/..")])
    expect(await found(allow('"../../apps/**"'), body)).toHaveLength(2)
  })

  it.each([
    ["a line break after a query", '"../apps/ok?x=1\\n../../secret.md"', "../apps/ok", true],
    ["spaces around it", '" ../apps/main.ts"', "../apps/main.ts", true],
    ["an encoded slash", '"../apps%2F..%2Fsecret.md"', "../secret.md", false],
  ])(
    "reads a path in the front matter as it does a link: %s",
    async (_, resource, path, allowed) => {
      const broken = async (extra: string, body: string) =>
        (
          await validateFiles({
            [SETTINGS_PATH]: `rules:\n${allow('"../apps/**"')}`,
            "index.md": INDEX,
            "a.md": concept(extra, body),
          })
        ).findings.filter((f) => f.ruleId === "okf/broken-link").length
      expect(await broken(`resource: ${resource}`, "")).toBe(allowed ? 0 : 1)
      expect(await broken("", `[a](${path})`)).toBe(allowed ? 0 : 1)
    },
  )

  it("finds a file by its encoded path in the front matter", async () => {
    const result = await validateFiles({
      "index.md": INDEX,
      "my file.txt": "",
      "a.md": concept("resource: my%20file.txt"),
    })
    expect(result.findings.filter((f) => f.ruleId === "okf/broken-link")).toEqual([])
  })

  it("keeps the globs that are well formed", async () => {
    expect(await found(allow('"../x/**", 42'), "[a](../x/y.ts)")).toEqual([
      expect.stringContaining("Each `allow` entry must be a glob string."),
    ])
  })

  it("allows a path in the front matter", async () => {
    const files = (rules: string) => ({
      [SETTINGS_PATH]: rules,
      "index.md": INDEX,
      "a.md": concept("sources:\n  - id: code\n    resource: ../apps/main.ts"),
    })
    const broken = async (rules: string) =>
      (await validateFiles(files(rules))).findings.filter((f) => f.ruleId === "okf/broken-link")
    expect(await broken("")).toHaveLength(1)
    expect(await broken(`rules:\n${allow("../apps/**")}`)).toEqual([])
  })
})

describe("relaxedSummary", () => {
  it("counts what's off, lowered, or excepted, and not what's raised", async () => {
    expect(relaxedSummary((await withRules("  okforest/slug: error\n")).adjusted)).toBeUndefined()
    const { adjusted } = await withRules(
      "  okforest/slug: off\n  okf/title: info\n  okforest/wikilink: error\n  okf/broken-link: { severity: info, allow: [x] }\n",
    )
    expect(relaxedSummary(adjusted)).toBe(
      "3 rules relaxed in .okforest/settings.yaml (1 off, 2 lowered, 1 with exceptions)",
    )
    expect(relaxedSummary(adjusted.filter((rule) => rule.ruleId === "okforest/slug"))).toBe(
      "1 rule relaxed in .okforest/settings.yaml (1 off)",
    )
  })
})
