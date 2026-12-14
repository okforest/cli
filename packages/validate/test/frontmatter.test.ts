import { readFileSync } from "node:fs"
import { join } from "node:path"
import { checkFrontmatter } from "../src/frontmatter.js"

const CUSTOMER = {
  $schema: "https://json-schema.org/draft/2020-12/schema",
  title: "Customer",
  type: "object",
  required: ["segment", "owner"],
  additionalProperties: false,
  properties: {
    segment: { enum: ["retail", "b2b"] },
    owner: { $ref: "#/$defs/email" },
    code: { type: "string", pattern: "^[A-Z]{3}$", minLength: 3 },
    seats: { type: "integer", minimum: 1 },
    since: { type: "string", format: "date" },
    regions: { type: "array", items: { type: "string" }, maxItems: 2 },
    contact: {
      type: "object",
      required: ["name"],
      properties: { name: { type: "string" }, phone: { type: "string" } },
    },
    plan: { anyOf: [{ const: "gold" }, { type: "integer" }] },
  },
  $defs: { email: { type: "string", format: "email" } },
}

const check = (frontmatter: Record<string, unknown>) =>
  checkFrontmatter(CUSTOMER, { type: "Customer", ...frontmatter }, "Customer")

describe("checkFrontmatter", () => {
  it("finds nothing in frontmatter its type allows, OKF's own fields aside", () => {
    expect(
      check({
        title: "Acme Corp",
        verified: [{ by: "human:raj", at: "2026-06-30" }],
        segment: "b2b",
        owner: "raj@acme.example",
        code: "ACM",
        seats: 3,
        since: "2026-06-30",
        regions: ["us", "eu"],
        contact: { name: "Raj Patel" },
        plan: 3,
      }),
    ).toEqual([])
  })

  it("names a missing field as the key it's about, marked missing", () => {
    expect(check({ segment: "retail" })).toEqual([
      {
        path: ["owner"],
        message: "Missing `owner`, which the Customer type requires.",
        missing: true,
      },
    ])
    expect(
      check({ segment: "retail", owner: "raj@acme.example", contact: { phone: "555" } }),
    ).toEqual([
      {
        path: ["contact", "name"],
        message: "Missing `contact.name`, which the Customer type requires.",
        missing: true,
      },
    ])
  })

  it("puts each value's finding on its key, as okforest/type-schema says it", () => {
    const findings = check({
      segment: "wholesale",
      owner: "raj",
      code: "acm",
      seats: 0,
      since: "June 30",
      regions: ["us", "eu", "apac"],
      plan: "silver",
      notes: "Big account.",
    })
    expect(findings).toEqual([
      { path: ["segment"], message: "`segment` must be one of `retail`, `b2b` (got `wholesale`)." },
      { path: ["owner"], message: "`owner` must be an email address (got `raj`)." },
      { path: ["code"], message: "`code` must match the pattern `^[A-Z]{3}$` (got `acm`)." },
      { path: ["seats"], message: "`seats`: 0 is less than 1." },
      { path: ["since"], message: "`since` must be a date like `2026-06-30` (got `June 30`)." },
      { path: ["regions"], message: "`regions`: Array has too many items (3 > 2)." },
      {
        path: ["plan"],
        message: "`plan` doesn't match any of the forms the Customer type allows (got `silver`).",
      },
      { path: ["notes"], message: "`notes` isn't a field of the Customer type." },
    ])
  })

  it("is one finding, for the whole frontmatter, when the schema can't check a value", () => {
    const broken = { ...CUSTOMER, properties: { ...CUSTOMER.properties, code: { pattern: "([" } } }
    expect(
      checkFrontmatter(
        broken,
        { type: "Customer", segment: "b2b", owner: "raj@acme.example", code: "ACM" },
        "Customer",
        ".okforest/types/customer.schema.json",
      ),
    ).toEqual([
      {
        path: [],
        message: expect.stringMatching(
          /^\.okforest\/types\/customer\.schema\.json can't check this concept: /,
        ),
      },
    ])
  })

  it("imports only the schema validator, OKF's model, and its own helpers", () => {
    const src = join(import.meta.dirname, "..", "src")
    const imports = (file: string) =>
      [
        ...readFileSync(join(src, file), "utf8").matchAll(/^import (?!type ).* from "([^"]+)"/gm),
      ].map((m) => m[1])
    expect(imports("frontmatter.ts")).toEqual([
      "@cfworker/json-schema",
      "@okforest/okf",
      "./util.js",
    ])
    expect(imports("util.ts")).toEqual(["@okforest/okf"])
  })
})
