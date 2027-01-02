import { follow, usableSchemas } from "../src/frontmatter.js"
import { concept, only } from "./helpers.js"

const RULE = "okforest/type-schema"
const SCHEMA = ".okforest/types/note.schema.json"

/** A tree with one Note concept and a schema for Notes. */
const check = (schema: object | string, extra = "") =>
  only(RULE, {
    [SCHEMA]: typeof schema === "string" ? schema : JSON.stringify(schema, null, 2),
    "note.md": concept(extra),
  })

describe("okforest/type-schema", () => {
  it("follows $refs within the schema: pointers, anchors, and the root", async () => {
    const schema = {
      title: "Note",
      $defs: { email: { $anchor: "email", type: "string", format: "email" } },
      properties: {
        owner: { $ref: "#/$defs/email" },
        reviewer: { $ref: "#email" },
        parts: { type: "array", items: { $ref: "#/properties/owner" } },
        related: { type: "array", prefixItems: [{ $ref: "#" }] },
        first: { $ref: "#/properties/related/prefixItems/0" },
      },
    }
    expect(await check(schema, "owner: jane@acme.example\nreviewer: raj@acme.example")).toEqual([])
    expect(await check(schema, "owner: jane\nreviewer: raj")).toEqual([
      "note.md:5:1 error okforest/type-schema `owner` must be an email address (got `jane`).",
      "note.md:6:1 error okforest/type-schema `reviewer` must be an email address (got `raj`).",
    ])
  })

  it("reports $refs that lead nowhere, or outside the schema", async () => {
    for (const [ref, message] of [
      ["#missing", "`$ref` `#missing` leads nowhere in this schema."],
      ["#/properties/x/1", "`$ref` `#/properties/x/1` leads nowhere in this schema."],
      [
        "person.schema.json",
        "`$ref` `person.schema.json` can't be followed: a type schema refers only within itself (`#/$defs/...`).",
      ],
    ]) {
      const schema = { title: "Note", properties: { x: [{ $ref: ref }] } }
      expect(await check(schema), ref).toEqual([
        `${SCHEMA}:6:9 error okforest/type-schema ${message}`,
      ])
    }
  })

  it("reports $refs that come back to themselves, or name what every object has", async () => {
    for (const [a, b] of [
      ["#/$defs/a/$ref", "#"],
      ["#/$defs/b/$ref/x", "#/$defs/a/$ref/x"],
      ["#/toString", "#"],
      ["#/constructor", "#"],
      ["#/__proto__", "#"],
    ]) {
      const schema = { title: "Note", $defs: { a: { $ref: a }, b: { $ref: b } } }
      expect(await check(schema), a).toEqual([
        `${SCHEMA}:5:7 error okforest/type-schema \`$ref\` \`${a}\` leads nowhere in this schema.`,
      ])
    }
  })

  it("explains a failure reached through the same $ref more than once", async () => {
    const schema = {
      title: "Note",
      $defs: {
        part: { properties: { kind: { enum: ["a", "b"] }, part: { $ref: "#/$defs/part" } } },
      },
      properties: { part: { $ref: "#/$defs/part" } },
    }
    const extra = "part:\n  part:\n    part:\n      kind: c"
    expect(await check(schema, extra)).toEqual([
      "note.md:8:7 error okforest/type-schema `part.part.part.kind` must be one of `a`, `b` (got `c`).",
    ])
  })

  it("follows each $ref once, however many lead through it", async () => {
    const $defs: Record<string, object> = { d24: { $ref: "#" } }
    for (let i = 0; i < 24; i++) {
      $defs[`d${i}`] = { $ref: `#/$defs/d${i + 1}/$ref/$defs/d${i + 1}/$ref` }
    }
    expect(await check({ title: "Note", $defs })).toEqual([])
  })

  it("finds a schema's anchors once, and the first of two the same", async () => {
    const properties: Record<string, object> = {}
    for (let i = 0; i < 20_000; i++) properties[`p${i}`] = { $ref: "#a" }
    const $defs = [{ $anchor: "a" }, { $anchor: "a", x: 1 }]
    const data = { title: "Note", $defs, properties }
    const schema = { path: SCHEMA, text: "", data, name: "Note", locate: () => undefined }
    const start = performance.now()
    const { usable } = usableSchemas([schema])
    expect(performance.now() - start).toBeLessThan(1000)
    expect(follow(usable.get("Note")?.data ?? {}, "#a")).toEqual({ $anchor: "a" })
  })

  it("follows a $ref again after one too deep to follow", () => {
    const $defs: Record<string, object> = { d20000: { $ref: "#" } }
    for (let i = 0; i < 20_000; i++) $defs[`d${i}`] = { $ref: `#/$defs/d${i + 1}/$ref` }
    const schema = { $defs }
    expect(() => follow(schema, "#/$defs/d0/$ref")).toThrow(RangeError)
    for (let i = 20_000; i >= 0; i -= 500) follow(schema, `#/$defs/d${i}/$ref`)
    expect(follow(schema, "#/$defs/d1/$ref")).toBe(schema)
  })

  it("reports a schema nested too deeply to check", async () => {
    const deep = `{"title": "Note", "x": ${"[".repeat(20_000)}${"]".repeat(20_000)}}`
    expect(await check(deep)).toEqual([
      `${SCHEMA}:1:1 error okforest/type-schema This schema is too deep to check: its values nest, or its \`$ref\`s lead to one another, thousands deep.`,
    ])
  })

  it("reads a $ref in front matter as a key like any other", async () => {
    const schema = { title: "Note", properties: { $ref: { type: "number" } } }
    expect(await check(schema, 'x: 1\n$ref: "#/$ref"')).toEqual([
      "note.md:6:1 error okforest/type-schema `$ref` must be a number (got a string).",
    ])
  })

  it("explains each kind of failure in the concept's words", async () => {
    const schema = {
      $schema: "http://json-schema.org/draft-07/schema#",
      title: "Note",
      properties: {
        kind: { const: "memo" },
        size: { anyOf: [{ type: "integer" }, { type: "null" }] },
        owner: {
          type: "object",
          properties: { team: { type: ["string", "array"] } },
          required: ["email"],
        },
        secret: false,
        code: { type: "string", pattern: "^[A-Z]+$" },
        host: { type: "string", format: "ipv4" },
        meta: { type: ["object", "null"] },
      },
    }
    const extra =
      "kind: letter\nsize: big\nowner:\n  team: 3\nsecret: yes\ncode: abc\nhost: example\nmeta: 3"
    expect(await check(schema, extra)).toEqual([
      "note.md:5:1 error okforest/type-schema `kind` must be `memo` (got `letter`).",
      "note.md:6:1 error okforest/type-schema `size` doesn't match any of the forms the Note type allows (got `big`).",
      "note.md:7:1 error okforest/type-schema Missing `owner.email`, which the Note type requires.",
      "note.md:8:3 error okforest/type-schema `owner.team` must be a string or a list (got a number).",
      "note.md:9:1 error okforest/type-schema `secret` isn't allowed in the Note type.",
      "note.md:10:1 error okforest/type-schema `code` must match the pattern `^[A-Z]+$` (got `abc`).",
      "note.md:11:1 error okforest/type-schema `host` must be in the `ipv4` format (got `example`).",
      "note.md:12:1 error okforest/type-schema `meta` must be a mapping or null (got a number).",
    ])
  })

  it("leaves OKF's fields out unless the schema names them", async () => {
    const closed = { title: "Note", additionalProperties: false }
    expect(await check(closed, "tags: [a]")).toEqual([])
    const named = { title: "Note", properties: { tags: { type: "array", minItems: 2 } } }
    expect(await check(named, "tags: [a]")).toEqual([
      "note.md:5:1 error okforest/type-schema `tags`: Array has too few items (1 < 2).",
    ])
  })

  it("reports an invalid or unsupported pattern on the schema file", async () => {
    const invalid = { title: "Note", properties: { code: { type: "string", pattern: "[" } } }
    const [invalidFinding] = await check(invalid, "code: x")
    expect(invalidFinding).toMatch(
      new RegExp(
        `^${SCHEMA.replaceAll(".", "\\.")}:6:7 error ${RULE} Pattern \`\\[\` isn't a valid regular expression: `,
      ),
    )

    const unsupported = {
      title: "Note",
      properties: { code: { type: "string", pattern: "^(a)\\1$" } },
    }
    expect(await check(unsupported, "code: aa")).toEqual([
      `${SCHEMA}:6:7 error ${RULE} Pattern \`^(a)\\1$\` can't be checked in linear time: backreferences aren't supported.`,
    ])
  })

  it("checks backtracking patterns and format: url quickly", async () => {
    const schema = {
      title: "Note",
      properties: {
        x: { type: "string", pattern: "^(a+)+$" },
        y: { type: "string", pattern: "^(a|a)*$" },
        site: { type: "string", format: "url" },
      },
    }
    const start = performance.now()
    const findings = await check(
      schema,
      `x: "${"a".repeat(35)}!"\ny: "${"a".repeat(35)}!"\nsite: "http://${"a".repeat(250)}!"`,
    )
    expect(findings).toHaveLength(3)
    expect(performance.now() - start).toBeLessThan(1_000)
  })

  it("stops a doubled $ref allOf chain instead of hanging (#131)", async () => {
    const $defs: Record<string, object> = { d25: {} }
    for (let i = 0; i < 25; i++) {
      $defs[`d${i}`] = { allOf: [{ $ref: `#/$defs/d${i + 1}` }, { $ref: `#/$defs/d${i + 1}` }] }
    }
    const schema = { title: "Note", $defs, $ref: "#/$defs/d0" }
    const start = performance.now()
    expect(await check(schema)).toEqual([
      `note.md:2:1 error ${RULE} ${SCHEMA} can't check this concept: Schema evaluation exceeded 100,000 steps.`,
    ])
    expect(performance.now() - start).toBeLessThan(1_000)
  })

  it("asks for a title that is text", async () => {
    expect(await check({ title: 3 })).toEqual([
      `${SCHEMA}:2:3 error ${RULE} A type schema needs a \`title\`: the type it's for, as concepts write it in \`type\`.`,
    ])
  })

  it("checks only concepts of a type that has a schema", async () => {
    const schema = { title: "Metric", required: ["unit"] }
    expect(await check(schema)).toEqual([])
    expect(
      await only(RULE, {
        [SCHEMA]: JSON.stringify({ title: "Note", required: ["owner"] }),
        "index.md": "# Notes\n",
        "untyped.md": "---\ntitle: No type\n---\n",
        "bare.md": "No frontmatter.\n",
      }),
    ).toEqual([])
  })
})
