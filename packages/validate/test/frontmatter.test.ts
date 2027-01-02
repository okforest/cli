import { readFileSync } from "node:fs"
import { join } from "node:path"
import { readTypeSchema } from "@okforest/okf"
import { vi } from "vitest"
import { checkFrontmatter, schemaValidator, usableSchemas } from "../src/frontmatter.js"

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
      "./linear.js",
      "./util.js",
    ])
    expect(imports("linear.ts")).toEqual([])
    expect(imports("util.ts")).toEqual(["@okforest/okf"])
  })

  it("finishes ReDoS patterns, patternProperties, and format: url attacks quickly", () => {
    const evilPattern = {
      title: "T",
      properties: { x: { type: "string", pattern: "^(a+)+$" } },
    }
    const evilAlt = {
      title: "T",
      properties: { x: { type: "string", pattern: "^(a|a)*$" } },
    }
    const evilProp = {
      title: "T",
      patternProperties: { "^(a+)+$": { type: "number" } },
    }
    const urlSchema = {
      title: "T",
      properties: { site: { type: "string", format: "url" } },
    }
    const slugSchema = {
      title: "T",
      properties: { slug: { type: "string", pattern: "^[a-z0-9]+(?:-[a-z0-9]+)*$" } },
    }

    const start = performance.now()
    expect(checkFrontmatter(evilPattern, { x: `${"a".repeat(35)}!` }, "T")).toEqual([
      {
        path: ["x"],
        message: `\`x\` must match the pattern \`^(a+)+$\` (got \`${"a".repeat(35)}!\`).`,
      },
    ])
    expect(checkFrontmatter(evilAlt, { x: `${"a".repeat(35)}!` }, "T")).toEqual([
      {
        path: ["x"],
        message: `\`x\` must match the pattern \`^(a|a)*$\` (got \`${"a".repeat(35)}!\`).`,
      },
    ])
    expect(checkFrontmatter(evilProp, { [`${"a".repeat(35)}!`]: "not-a-number" }, "T")).toEqual([])
    expect(checkFrontmatter(evilProp, { aaa: "not-a-number" }, "T")).toEqual([
      { path: ["aaa"], message: "`aaa` must be a number (got a string)." },
    ])
    for (const badUrl of [
      `http://${"a".repeat(250)}!`,
      `http://${":".repeat(20_000)}!`,
      `http://${"u@a.aa/".repeat(5_000)} `,
      `http://${"u@a.aa/".repeat(5_000)}\u3000`,
    ]) {
      expect(checkFrontmatter(urlSchema, { site: badUrl }, "T")).toHaveLength(1)
    }
    expect(checkFrontmatter(urlSchema, { site: "https://acme.example/docs" }, "T")).toEqual([])
    expect(checkFrontmatter(slugSchema, { slug: "hello-world-2" }, "T")).toEqual([])
    expect(checkFrontmatter(slugSchema, { slug: "Hello!" }, "T")).toHaveLength(1)
    expect(performance.now() - start).toBeLessThan(1_000)
  })

  it("reports an unsupported pattern or schema state-budget overrun when called directly", () => {
    const withBackref = {
      title: "T",
      properties: { x: { type: "string", pattern: "^(a)\\1$" } },
    }
    expect(
      checkFrontmatter(withBackref, { x: "aa" }, "T", ".okforest/types/t.schema.json"),
    ).toEqual([
      {
        path: [],
        message:
          ".okforest/types/t.schema.json can't check this concept: backreferences aren't supported",
      },
    ])

    const nonStringPattern = {
      title: "T",
      properties: { x: { type: "string", pattern: 5 } },
    }
    expect(
      checkFrontmatter(nonStringPattern, { x: "5" }, "T", ".okforest/types/t.schema.json"),
    ).toEqual([
      {
        path: [],
        message:
          ".okforest/types/t.schema.json can't check this concept: pattern must be a string (got a number)",
      },
    ])

    // Many distinct large patterns in one schema hit the total state budget instead of blowing up memory.
    const manyPatterns = {
      title: "T",
      properties: {
        x: {
          type: "string",
          anyOf: Array.from({ length: 20 }, (_, i) => ({ pattern: `a{0,2400}b${i}` })),
        },
      },
    }
    expect(
      checkFrontmatter(manyPatterns, { x: "a".repeat(200) }, "T", ".okforest/types/t.schema.json"),
    ).toEqual([
      {
        path: [],
        message:
          ".okforest/types/t.schema.json can't check this concept: the schema's patterns together expand to more than 25,000 states",
      },
    ])

    // Many edge-heavy patterns (low state count, high edge/work count) hit the per-schema work budget.
    const manyEdgeHeavy = {
      title: "T",
      properties: {
        x: {
          type: "string",
          anyOf: Array.from({ length: 60 }, (_, i) => ({
            pattern: `(?:${"|".repeat(95)}a){200}!${i}`,
          })),
        },
      },
    }
    expect(
      checkFrontmatter(manyEdgeHeavy, { x: "a".repeat(50) }, "T", ".okforest/types/t.schema.json"),
    ).toEqual([
      {
        path: [],
        message:
          ".okforest/types/t.schema.json can't check this concept: the schema's patterns together expand to more than 100,000 steps",
      },
    ])

    // Repeating one pattern 200 times via allOf executes the matcher once per input value.
    const oncePattern = {
      title: "T",
      properties: { x: { type: "string", allOf: [{ pattern: "^a+!$" }] } },
    }
    const repeatedPattern = {
      title: "T",
      properties: {
        x: { type: "string", allOf: Array.from({ length: 200 }, () => ({ pattern: "^a+!$" })) },
      },
    }
    // Warm up compiled matchers, then compare RegExp atom evaluations directly.
    const onceValidator = schemaValidator(oncePattern)
    const repeatedValidator = schemaValidator(repeatedPattern)
    onceValidator.validate({ x: "b" })
    repeatedValidator.validate({ x: "b" })
    const spy = vi.spyOn(RegExp.prototype, "test")
    try {
      expect(onceValidator.validate({ x: "aaa" }).valid).toBe(false)
      const callsOnce = spy.mock.calls.length
      expect(callsOnce).toBeGreaterThan(0)
      spy.mockClear()
      expect(repeatedValidator.validate({ x: "aaa" }).valid).toBe(false)
      expect(spy.mock.calls.length).toBe(callsOnce)
    } finally {
      spy.mockRestore()
    }
    expect(checkFrontmatter(repeatedPattern, { x: "aaa" }, "T")).toHaveLength(200)

    // Doubled $ref + allOf DAG hits MAX_VALIDATION_STEPS instead of hanging (#131).
    const $defs: Record<string, object> = { d30: {} }
    for (let i = 0; i < 30; i++) {
      $defs[`d${i}`] = { allOf: [{ $ref: `#/$defs/d${i + 1}` }, { $ref: `#/$defs/d${i + 1}` }] }
    }
    const dagSchema = {
      title: "T",
      $defs,
      properties: { bomb: { $ref: "#/$defs/d0" }, ok: { type: "string" } },
    }
    expect(checkFrontmatter(dagSchema, { bomb: {} }, "T", ".okforest/types/t.schema.json")).toEqual(
      [
        {
          path: [],
          message:
            ".okforest/types/t.schema.json can't check this concept: Schema evaluation exceeded 100,000 steps.",
        },
      ],
    )
    // Subsequent calls on the same cached validator start with a fresh step counter.
    expect(checkFrontmatter(dagSchema, { ok: "fine" }, "T")).toEqual([])

    // Many failed `not` choices stay linear in `leaves()` and cap findings at 500 + summary.
    const manyNot = {
      title: "T",
      $defs: {
        d0: { allOf: Array.from({ length: 220 }, () => ({ $ref: "#/$defs/e" })) },
        e: { allOf: Array.from({ length: 220 }, () => ({ not: true })) },
      },
      properties: { b: { $ref: "#/$defs/d0" } },
    }
    const notFindings = checkFrontmatter(manyNot, { b: 1 }, "T")
    expect(notFindings).toHaveLength(501)
    expect(notFindings.at(-1)).toEqual({
      path: [],
      message: "Stopped after 500 findings (47,900 more omitted).",
    })

    // Doubled chain ending in a large failing enum stays bounded in memory and output.
    const enumDefs: Record<string, object> = {
      d14: { enum: Array.from({ length: 1_000 }, (_, i) => `v${i}`) },
    }
    for (let i = 0; i < 14; i++) {
      enumDefs[`d${i}`] = { allOf: [{ $ref: `#/$defs/d${i + 1}` }, { $ref: `#/$defs/d${i + 1}` }] }
    }
    const enumFindings = checkFrontmatter(
      { title: "T", $defs: enumDefs, properties: { b: { $ref: "#/$defs/d0" } } },
      { b: "nope" },
      "T",
    )
    expect(enumFindings).toHaveLength(501)
    expect(enumFindings[0]?.message).toContain(", ... (980 more) (got `nope`).")
    expect(enumFindings.at(-1)).toEqual({
      path: [],
      message: "Stopped after 500 findings (15,884 more omitted).",
    })

    // Doubled chain ending in a 300 KB failing const stays small in memory
    // (previously crashed V8 with heap OOM from JSON.stringify($const) per failure).
    const constDefs: Record<string, object> = { d14: { const: "x".repeat(300_000) } }
    for (let i = 0; i < 14; i++) {
      constDefs[`d${i}`] = { allOf: [{ $ref: `#/$defs/d${i + 1}` }, { $ref: `#/$defs/d${i + 1}` }] }
    }
    const constSchema = {
      title: "T",
      $defs: constDefs,
      properties: { b: { $ref: "#/$defs/d0" } },
    }
    const rawConst = schemaValidator(constSchema).validate({ b: "nope" })
    expect(rawConst.valid).toBe(false)
    expect(rawConst.errors.every((u) => u.error.length < 100)).toBe(true)
    const constFindings = checkFrontmatter(constSchema, { b: "nope" }, "T")
    expect(constFindings).toHaveLength(501)
    expect(constFindings[0]?.message).toBe(`\`b\` must be \`${"x".repeat(57)}...\` (got \`nope\`).`)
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

  it("reports invalid or unsupported patterns on the schema file, skipping data keywords", () => {
    const invalid = schema(".okforest/types/a-invalid.schema.json", {
      title: "A",
      properties: { code: { type: "string", pattern: "[" } },
    })
    const backref = schema(".okforest/types/b-backref.schema.json", {
      title: "B",
      patternProperties: { "^(a)\\1$": { type: "string" } },
    })
    const tooDeep = schema(".okforest/types/c-deep.schema.json", {
      title: "C",
      $defs: { tag: { pattern: `${"(".repeat(101)}a${")".repeat(101)}` } },
    })
    const viaRef = schema(".okforest/types/d-ref.schema.json", {
      title: "D",
      custom: { bad: { pattern: "a{5001}" } },
      properties: { x: { $ref: "#/custom/bad" } },
    })
    const inlineFlags = schema(".okforest/types/e-flags.schema.json", {
      title: "E",
      properties: { tag: { pattern: "(?i:ok)" } },
    })
    const viaAnchor = schema(".okforest/types/f-anchor.schema.json", {
      title: "F",
      properties: { x: { $ref: "#code" } },
      $defs: { code: { $anchor: "code", pattern: "[" } },
    })
    const viaCustomAnchor = schema(".okforest/types/g-custom-anchor.schema.json", {
      title: "G",
      properties: { x: { $ref: "#custom_code" } },
      custom: { code: { $anchor: "custom_code", pattern: "[" } },
    })
    const viaChainedRef = schema(".okforest/types/h-chained.schema.json", {
      title: "H",
      properties: { x: { $ref: "#/custom/a/$ref/zz" } },
      custom: { a: { $ref: "#/custom/b" }, b: { zz: { pattern: "[" } } },
    })
    const nonString = schema(".okforest/types/i-nonstring.schema.json", {
      title: "I",
      properties: { x: { pattern: 5 } },
    })
    const overBudget = schema(".okforest/types/j-budget.schema.json", {
      title: "J",
      properties: {
        x: {
          anyOf: Array.from({ length: 10 }, (_, i) => ({ pattern: `a{0,2400}b${i}` })),
        },
      },
    })
    const edgeBomb = schema(".okforest/types/k-edges.schema.json", {
      title: "K",
      properties: { x: { pattern: `^(?:${"|".repeat(5_000)}a){1600}$` } },
    })
    const workOverBudget = schema(".okforest/types/l-work-budget.schema.json", {
      title: "L",
      properties: {
        x: {
          anyOf: Array.from({ length: 60 }, (_, i) => ({
            pattern: `(?:${"|".repeat(95)}a){200}!${i}`,
          })),
        },
      },
    })
    const itemsTuple = schema(".okforest/types/m-items-tuple.schema.json", {
      title: "M",
      properties: {
        pair: { items: [{ type: "string" }, { pattern: "[" }] },
      },
    })
    // A property named `pattern`, and data keywords holding `pattern` keys,
    // are not JSON Schema `pattern` keywords.
    const safeData = schema(".okforest/types/z-safe.schema.json", {
      title: "Z",
      properties: {
        pattern: {
          type: "string",
          const: "[",
          enum: ["[", "(?i:ok)"],
          default: "^(a)\\1$",
          examples: [{ pattern: "[" }],
        },
        slug: { type: "string", pattern: "^[a-z0-9]+(?:-[a-z0-9]+)*$" },
      },
    })

    const { usable, problems } = usableSchemas([
      invalid,
      backref,
      tooDeep,
      viaRef,
      inlineFlags,
      viaAnchor,
      viaCustomAnchor,
      viaChainedRef,
      nonString,
      overBudget,
      edgeBomb,
      workOverBudget,
      itemsTuple,
      safeData,
    ])
    expect([...usable.keys()]).toEqual(["Z"])
    expect(problems).toEqual([
      {
        file: invalid.path,
        path: ["properties", "code", "pattern"],
        line: 6,
        column: 7,
        message: expect.stringMatching(/^Pattern `\[` isn't a valid regular expression: /),
      },
      {
        file: backref.path,
        path: ["patternProperties", "^(a)\\1$"],
        line: 4,
        column: 5,
        message:
          "Pattern `^(a)\\1$` can't be checked in linear time: backreferences aren't supported.",
      },
      {
        file: tooDeep.path,
        path: ["$defs", "tag", "pattern"],
        line: 5,
        column: 7,
        message: expect.stringMatching(
          /can't be checked in linear time: more than 100 nested groups aren't supported\.$/,
        ),
      },
      {
        file: viaRef.path,
        path: ["custom", "bad", "pattern"],
        line: 5,
        column: 7,
        message:
          "Pattern `a{5001}` can't be checked in linear time: it expands to more than 5,000 states.",
      },
      {
        file: inlineFlags.path,
        path: ["properties", "tag", "pattern"],
        line: 5,
        column: 7,
        message: expect.stringMatching(
          /^Pattern `\(\?i:ok\)` (can't be checked in linear time: inline flags|isn't a valid regular expression:)/,
        ),
      },
      {
        file: viaAnchor.path,
        path: ["$defs", "code", "pattern"],
        line: 11,
        column: 7,
        message: expect.stringMatching(/^Pattern `\[` isn't a valid regular expression: /),
      },
      {
        file: viaCustomAnchor.path,
        path: ["custom", "code", "pattern"],
        line: 11,
        column: 7,
        message: expect.stringMatching(/^Pattern `\[` isn't a valid regular expression: /),
      },
      {
        file: viaChainedRef.path,
        path: ["custom", "b", "zz", "pattern"],
        line: 14,
        column: 9,
        message: expect.stringMatching(/^Pattern `\[` isn't a valid regular expression: /),
      },
      {
        file: nonString.path,
        path: ["properties", "x", "pattern"],
        line: 5,
        column: 7,
        message: "`pattern` must be a string (got a number).",
      },
      {
        file: overBudget.path,
        path: ["properties", "x", "anyOf", 5, "pattern"],
        line: 22,
        column: 11,
        message: "This schema's patterns together expand to more than 25,000 states.",
      },
      {
        file: edgeBomb.path,
        path: ["properties", "x", "pattern"],
        line: 5,
        column: 7,
        message: expect.stringMatching(
          /can't be checked in linear time: it expands to too many steps\.$/,
        ),
      },
      {
        file: workOverBudget.path,
        path: ["properties", "x", "anyOf", 5, "pattern"],
        line: 22,
        column: 11,
        message: "This schema's patterns together expand to more than 100,000 steps.",
      },
      {
        file: itemsTuple.path,
        path: ["properties", "pair", "items", 1, "pattern"],
        line: 10,
        column: 11,
        message: expect.stringMatching(/^Pattern `\[` isn't a valid regular expression: /),
      },
    ])
  })

  it("locates thousands of deferred $ref targets in linear time", () => {
    const custom: Record<string, object> = {}
    const properties: Record<string, object> = {}
    for (let i = 0; i < 4_000; i++) {
      custom[`p${i}`] = { pattern: i === 3_999 ? "[" : "^a+$" }
      properties[`p${i}`] = { $ref: `#/custom/p${i}` }
    }
    const data = { title: "ManyRefs", custom, properties }
    const start = performance.now()
    const { usable, problems } = usableSchemas([
      {
        path: ".okforest/types/many.schema.json",
        text: "",
        data,
        name: "ManyRefs",
        locate: () => undefined,
      },
    ])
    expect(performance.now() - start).toBeLessThan(500)
    expect(usable.size).toBe(0)
    expect(problems).toEqual([
      {
        file: ".okforest/types/many.schema.json",
        path: ["custom", "p3999", "pattern"],
        line: 1,
        column: 1,
        message: expect.stringMatching(/^Pattern `\[` isn't a valid regular expression: /),
      },
    ])
  })
})
