import { readFileSync } from "node:fs"
import { join } from "node:path"
import { parseTree } from "@okforest/okf"
import { readTreeFiles } from "@okforest/okf/node"
import { validate } from "../src/index.js"
import { FIXTURES, lines, NOW, validateDir } from "./helpers.js"

// OKF's sample bundles, in both versions: fixtures/okf-samples (OKF 0.2,
// from Google's deprecated repository) and fixtures/okf-samples-0.3
// (refreshed with `pnpm fixtures:refresh`). They are conformant: no errors.
// Warnings are genuine issues; the snapshots make any upstream change
// reviewable.
const samples = ["okf-samples", "okf-samples-0.3"].flatMap((dir) => {
  const source = JSON.parse(readFileSync(join(FIXTURES, dir, "SOURCE.json"), "utf8")) as {
    bundles: string[]
  }
  // Named with "/" on every platform, so the snapshots' names match.
  return source.bundles.map((bundle) => `${dir}/${bundle}`)
})

describe("OKF sample bundles", () => {
  it.each(samples)("%s", async (bundle) => {
    const result = await validateDir(join(FIXTURES, bundle))
    expect(result.errors).toBe(0)
    expect({
      concepts: result.concepts,
      files: result.files,
      findings: lines(result.findings),
    }).toMatchSnapshot()
  })

  it("reports every path acme_retail wrote from the tree's root, once it's declared OKF 0.3", async () => {
    const files = await readTreeFiles(join(FIXTURES, "okf-samples", "acme_retail"))
    const as03 = files.map((file) =>
      file.path === "index.md"
        ? { ...file, text: `---\nokf_version: "0.3"\n---\n\n${file.text}` }
        : file,
    )
    const { findings } = await validate(parseTree(as03), { now: NOW })
    const broken = findings.filter(({ ruleId }) => ruleId === "okf/broken-link")
    expect(broken.map(({ file, message }) => `${file} ${message.split(" ")[0]}`)).toEqual([
      "computations/gross-margin-period.md `skills/run-on-bq.md`",
      "computations/gross-margin-period.md `attesters/sql_equality.py`",
      "computations/gross-margin-period.md `policies/margin-standard.md`",
      "computations/gross-margin-period.md `policies/revenue-recognition.md`",
      "computations/revenue-ytd.md `skills/run-on-bq.md`",
      "computations/revenue-ytd.md `attesters/sql_equality.py`",
      "computations/revenue-ytd.md `policies/revenue-recognition.md`",
      "computations/revenue-ytd.md `tables/orders.md`",
      "metrics/gross-margin.md `policies/margin-standard.md`",
      "metrics/gross-margin.md `policies/revenue-recognition.md`",
      "metrics/revenue.md `policies/revenue-recognition.md`",
      "tables/orders.md `policies/revenue-recognition.md`",
    ])
  })
})
