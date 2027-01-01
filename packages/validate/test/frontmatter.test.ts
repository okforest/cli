import { readFileSync } from "node:fs"
import { join } from "node:path"
import { readTypeSchema } from "@okforest/okf"
import { checkFrontmatter, usableSchemas } from "../src/frontmatter.js"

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

  it("names fields as they're written, whatever characters they have", () => {
    const schema = {
      title: "Customer",
      properties: {
        région: { type: "string" },
        "account owner": { type: "string" },
        "a/b~c%": { type: "string" },
      },
    }
    expect(
      checkFrontmatter(schema, { région: 1, "account owner": 2, "a/b~c%": 3 }, "Customer"),
    ).toEqual([
      { path: ["région"], message: "`région` must be a string (got a number)." },
      { path: ["account owner"], message: "`account owner` must be a string (got a number)." },
      { path: ["a/b~c%"], message: "`a/b~c%` must be a string (got a number)." },
    ])
  })

  it("reports a field the type doesn't have once, whatever characters it has", () => {
    const schema = { title: "Customer", properties: {}, additionalProperties: false }
    expect(checkFrontmatter(schema, { "account owner": 1 }, "Customer")).toEqual([
      {
        path: ["account owner"],
        message: "`account owner` isn't a field of the Customer type.",
      },
    ])
  })

  it("reports a field whose name has a lone surrogate, rather than throwing", () => {
    const schema = {
      title: "Customer",
      properties: { owner: { type: "object", additionalProperties: false } },
    }
    expect(checkFrontmatter(schema, { owner: { "\ud800": 1 } }, "Customer")).toEqual([
      {
        path: ["owner", "\ud800"],
        message: "`owner.\ud800` isn't a field of the Customer type.",
      },
    ])
  })

  it("checks a schema by the keywords of the draft it declares", () => {
    const pair = { items: [{ type: "string" }], additionalItems: false }
    const found = ($schema: string) =>
      checkFrontmatter({ $schema, title: "T", properties: { pair } }, { pair: ["a", 2] }, "T")
    // `items` as a list went in 2020-12; draft 6 is checked as 7, which has it.
    for (const draft of ["draft-04", "draft-06", "draft-07"]) {
      expect(found(`http://json-schema.org/${draft}/schema#`)).toContainEqual({
        path: ["pair", 1],
        message: "`pair[1]` isn't allowed in the T type.",
      })
    }
    expect(found("https://json-schema.org/draft/2020-12/schema")).toEqual([])
  })

  it("imports only the schema validator, OKF's model, and its own helpers", () => {
    const src = join(import.meta.dirname, "..", "src")
    const imports = (file: string) =>
      [
        ...readFileSync(join(src, file), "utf8").matchAll(
          /^import (?!type )[^"]* from "([^"]+)"/gm,
        ),
      ].map((m) => m[1])
    expect(imports("frontmatter.ts")).toEqual([
      "@cfworker/json-schema",
      "@okforest/okf",
      "./util.js",
    ])
    expect(imports("util.ts")).toEqual(["@okforest/okf"])
  })
})

describe("usableSchemas", () => {
  const schema = (path: string, value: unknown) =>
    readTypeSchema(path, typeof value === "string" ? value : JSON.stringify(value, null, 2))

  it("returns usable schemas by type, including valid local $refs and absent type", () => {
    const note = {
      title: "Note",
      $defs: { email: { $anchor: "email", type: "string", format: "email" } },
      properties: {
        owner: { $ref: "#/$defs/email" },
        reviewer: { $ref: "#email" },
        self: { $ref: "#" },
      },
    }
    const { usable, problems } = usableSchemas([
      schema(".okforest/types/customer.schema.json", CUSTOMER),
      schema(".okforest/types/note.schema.json", note),
    ])
    expect(problems).toEqual([])
    expect([...usable.keys()]).toEqual(["Customer", "Note"])
    expect(usable.get("Customer")).toEqual({
      path: ".okforest/types/customer.schema.json",
      data: CUSTOMER,
    })
    expect(usable.get("Note")).toEqual({
      path: ".okforest/types/note.schema.json",
      data: note,
    })
  })

  it("reports each reason a schema isn't usable, keeping locations", () => {
    const { usable, problems } = usableSchemas([
      schema(".okforest/types/a-syntax.schema.json", '{\n  "title":\n}'),
      schema(".okforest/types/b-array.schema.json", [1, 2]),
      schema(".okforest/types/c-no-title.schema.json", { type: "object" }),
      schema(".okforest/types/d-bad-title.schema.json", { title: 42 }),
      schema(".okforest/types/e-wrong-type.schema.json", { title: "Metric", type: "string" }),
      schema(".okforest/types/f-dangling-local.schema.json", {
        title: "Vendor",
        properties: { owner: { $ref: "#/$defs/missing" } },
      }),
      schema(".okforest/types/g-external-ref.schema.json", {
        title: "Account",
        properties: { owner: { $ref: "person.schema.json" } },
      }),
    ])
    expect(usable.size).toBe(0)
    expect(problems).toEqual([
      {
        file: ".okforest/types/a-syntax.schema.json",
        path: [],
        line: 1,
        column: 1,
        message: expect.stringMatching(/^Not valid JSON:/),
      },
      {
        file: ".okforest/types/b-array.schema.json",
        path: [],
        line: 1,
        column: 1,
        message: "A type schema must be a JSON object (got a list).",
      },
      {
        file: ".okforest/types/c-no-title.schema.json",
        path: [],
        line: 1,
        column: 1,
        message:
          "A type schema needs a `title`: the type it's for, as concepts write it in `type`.",
      },
      {
        file: ".okforest/types/d-bad-title.schema.json",
        path: ["title"],
        line: 2,
        column: 3,
        message:
          "A type schema needs a `title`: the type it's for, as concepts write it in `type`.",
      },
      {
        file: ".okforest/types/e-wrong-type.schema.json",
        path: ["type"],
        line: 3,
        column: 3,
        message:
          "A type schema describes frontmatter, which is a mapping: its `type` must be `object`, not `string`.",
      },
      {
        file: ".okforest/types/f-dangling-local.schema.json",
        path: ["properties", "owner", "$ref"],
        line: 5,
        column: 7,
        message: "`$ref` `#/$defs/missing` leads nowhere in this schema.",
      },
      {
        file: ".okforest/types/g-external-ref.schema.json",
        path: ["properties", "owner", "$ref"],
        line: 5,
        column: 7,
        message:
          "`$ref` `person.schema.json` can't be followed: a type schema refers only within itself (`#/$defs/...`).",
      },
    ])
  })

  it("picks the first file by path for a type, even when that file has a dangling $ref", () => {
    const a = schema(".okforest/types/a-customer.schema.json", {
      title: "Customer",
      type: "object",
      properties: { segment: { type: "string" } },
    })
    const b = schema(".okforest/types/b-customer.schema.json", {
      title: "Customer",
      type: "object",
      properties: { owner: { type: "string" } },
    })
    // Passing in reverse order still lets the earlier path win.
    const dup = usableSchemas([b, a])
    expect(dup.usable.get("Customer")?.path).toBe(a.path)
    expect(dup.problems).toEqual([
      {
        file: b.path,
        path: ["title"],
        line: 2,
        column: 3,
        message: `${a.path} is already the schema for \`Customer\`; a type has one schema.`,
      },
    ])
    // Passing the same path twice keeps the first entry.
    expect(usableSchemas([a, a]).usable.get("Customer")?.path).toBe(a.path)

    // A first file whose $ref leads nowhere still takes the title, so a second
    // file for the same type isn't used either.
    const brokenFirst = schema(".okforest/types/a-customer.schema.json", {
      title: "Customer",
      properties: { owner: { $ref: "#missing" } },
    })
    const withBrokenFirst = usableSchemas([brokenFirst, b])
    expect(withBrokenFirst.usable.size).toBe(0)
    expect(withBrokenFirst.problems).toEqual([
      {
        file: brokenFirst.path,
        path: ["properties", "owner", "$ref"],
        line: 5,
        column: 7,
        message: "`$ref` `#missing` leads nowhere in this schema.",
      },
      {
        file: b.path,
        path: ["title"],
        line: 2,
        column: 3,
        message: `${brokenFirst.path} is already the schema for \`Customer\`; a type has one schema.`,
      },
    ])

    // A first file with a syntax error or wrong `type` doesn't claim the title,
    // so a later valid schema for that type is still usable.
    const wrongTypeFirst = schema(".okforest/types/a-customer.schema.json", {
      title: "Customer",
      type: "array",
    })
    const withWrongTypeFirst = usableSchemas([wrongTypeFirst, b])
    expect(withWrongTypeFirst.usable.get("Customer")?.path).toBe(b.path)
    expect(withWrongTypeFirst.problems).toEqual([
      {
        file: wrongTypeFirst.path,
        path: ["type"],
        line: 3,
        column: 3,
        message:
          "A type schema describes frontmatter, which is a mapping: its `type` must be `object`, not `array`.",
      },
    ])
  })

  it("keeps the line and column from schema.error as given", () => {
    const withPos = usableSchemas([
      {
        path: ".okforest/types/broken.schema.json",
        text: "{\n  bad\n}",
        data: undefined,
        error: { message: "Not valid JSON: bad token.", line: 2, column: 3 },
        locate: () => undefined,
      },
    ])
    expect(withPos.usable.size).toBe(0)
    expect(withPos.problems).toEqual([
      {
        file: ".okforest/types/broken.schema.json",
        path: [],
        line: 2,
        column: 3,
        message: "Not valid JSON: bad token.",
      },
    ])
  })
})
