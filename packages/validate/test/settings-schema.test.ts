import { readFileSync } from "node:fs"
import { parseTree } from "@okforest/okf"
import Ajv2020 from "ajv/dist/2020.js"
import { defaultRules, SETTINGS_KEYS } from "../src/index.js"
import { allowedSeverities } from "../src/rule-settings.js"
import { only } from "./helpers.js"

// schemas/settings.schema.json is what editors use (published at
// www.okforest.ai/schemas/settings.schema.json); the okforest/settings and
// okforest/settings-keys rules are what validation uses. They must agree:
// a file the schema accepts has no findings from either rule, and the other
// way round.
const schema = JSON.parse(
  readFileSync(new URL("../schemas/settings.schema.json", import.meta.url), "utf8"),
)
// markdownDescription is the hover text VS Code's YAML extension shows.
const ajv = new Ajv2020({ allErrors: true, strict: true })
ajv.addKeyword("markdownDescription")
const valid = ajv.compile(schema)

const CASES: [name: string, yaml: string][] = [
  ["empty", ""],
  [
    "every setting",
    "name: Sales knowledge\ndescription: Deals and pricing.\nignore: [README.md, drafts/]\n",
  ],
  ["empty list", "ignore: []\n"],
  ["name at the limit", `name: ${"n".repeat(100)}\n`],
  ["name over the limit", `name: ${"n".repeat(101)}\n`],
  ["name at the limit in emoji", `name: ${"🌲".repeat(100)}\n`],
  ["description at the limit", `description: ${"d".repeat(4000)}\n`],
  ["description over the limit", `description: ${"d".repeat(4001)}\n`],
  ["blank name", 'name: "  "\n'],
  ["name that isn't text", "name: 7\n"],
  ["description as a list", "description: [a]\n"],
  ["ignore not a list", "ignore: FOLLOWUPS.md\n"],
  ["blank ignore entry", 'ignore: [ok, ""]\n'],
  ["misspelled key", "nmae: Sales\n"],
  ["unknown key", "color: green\n"],
  ["not a mapping", "- name\n"],
  ["no rules", "rules: {}\n"],
  ["rules not a mapping", "rules: [okforest/slug]\n"],
  ["rules left empty", "rules:\n"],
  ["rule off", "rules:\n  okforest/slug: off\n"],
  ["rule off as false", "rules:\n  okforest/slug: false\n"],
  ["rule left empty", "rules:\n  okforest/slug:\n"],
  ["rule with its severity in a mapping", "rules:\n  okforest/slug: { severity: error }\n"],
  ["rule with an empty mapping", "rules:\n  okforest/slug: {}\n"],
  ["unknown severity", "rules:\n  okforest/slug: warn\n"],
  ["unknown rule", "rules:\n  okforest/slugs: off\n"],
  ["unknown option", "rules:\n  okforest/slug: { allow: [a] }\n"],
  ["OKF error kept", "rules:\n  okf/type: error\n"],
  ["OKF error lowered", "rules:\n  okf/type: { severity: warning }\n"],
  ["settings rule off", "rules:\n  okforest/settings-keys: off\n"],
  ["settings rule raised", "rules:\n  okforest/settings-keys: error\n"],
  ["allowed links", 'rules:\n  okf/broken-link: { allow: ["../../apps/**"] }\n'],
  ["allow not a list", "rules:\n  okf/broken-link: { allow: ../apps }\n"],
  ["blank allow entry", 'rules:\n  okf/broken-link: { allow: [ok, " "] }\n'],
  ["diagrams, which OKForest no longer reads", "diagrams:\n  mermaid:\n    renderer: pele\n"],
]

describe("settings.schema.json", () => {
  it("names exactly the settings the rules know", () => {
    expect(Object.keys(schema.properties).sort()).toEqual([...SETTINGS_KEYS].sort())
  })

  it("lists every rule, with the severities and options it takes", () => {
    const entry = (rule: (typeof defaultRules)[number]) => {
      const allowed = allowedSeverities(rule)
      const severity = !allowed.includes("off")
        ? allowed.length === 1
          ? "required"
          : "alwaysOn"
        : "severity"
      const own = Object.keys(rule.options ?? {})
      return {
        description: rule.description,
        anyOf: [
          { $ref: `#/$defs/${severity}` },
          {
            type: "object",
            additionalProperties: false,
            properties: {
              severity: { $ref: `#/$defs/${severity}` },
              ...Object.fromEntries(own.map((name) => [name, { $ref: "#/$defs/globs" }])),
            },
          },
        ],
      }
    }
    expect(schema.properties.rules.properties).toEqual(
      Object.fromEntries(defaultRules.map((rule) => [rule.id, entry(rule)])),
    )
  })

  it.each(CASES)("agrees with the rules: %s", async (_, yaml) => {
    const data = parseTree([{ path: ".okforest/settings.yaml", text: yaml }]).settings?.data
    const files = { ".okforest/settings.yaml": yaml }
    const findings = [
      ...(await only("okforest/settings", files)),
      ...(await only("okforest/settings-keys", files)),
    ]
    const accepted = data !== undefined && valid(data)
    expect({ accepted, ruleFindings: findings.length > 0 }).toEqual({
      accepted,
      ruleFindings: !accepted,
    })
  })
})
