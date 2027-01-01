import type { Rule } from "../types.js"
import { show } from "../util.js"
import { actorsOf, eachConcept, isActor, reporter } from "./fields.js"

/** What a group's name ends in. `crew`, `council`, and `board` aren't here:
 * they're surnames too. */
const GROUP = /^(?:team|group|panel|committee|department|dept|squad)s?$/

/** What a person's role on a team ends in: `team-lead`. */
const ROLE = /^(?:lead|leader|manager|member|head)$/

/** The name in an actor's ID: `jane` in `jane+okf@acme.example`, an address,
 * and in `@jane`, a handle. */
function nameIn(id: string): string {
  const [name = "", domain] = id.replace(/^@/, "").split("@")
  return domain === undefined ? name : (name.split("+")[0] as string)
}

/** Whether an actor's ID reads as a group's name: `finance-team`, `ITTeam`, or
 * `team-finance`. */
function looksLikeGroup(id: string): boolean {
  const words = nameIn(id)
    .normalize("NFC")
    .replace(/([\p{Ll}\p{N}])(\p{Lu})/gu, "$1 $2")
    .replace(/(\p{Lu})(\p{Lu}\p{Ll})/gu, "$1 $2")
    .toLowerCase()
    .split(/[^\p{L}\p{M}\p{N}]+/u)
    .filter(Boolean)
  const last = words.at(-1) ?? ""
  return GROUP.test(last) || (words[0] === "team" && !ROLE.test(last))
}

/** The ID to suggest after `team:`: `finance` for `team-finance`, but an
 * address as it is, or it would be another's. */
const groupId = (id: string): string =>
  id.includes("@") ? id : id.replace(/^team[-_.](?=[\p{L}\p{N}])/iu, "")

/** Only `human:` makes a concept human-reviewed (OKF §5.3), and it's for one
 * person (§7). This guesses from a name, so it's OKForest's, not OKF's. */
export const humanActor: Rule = {
  id: "okforest/human-actor",
  severity: "warning",
  description:
    "A `human:` actor names one person, not a group such as `human:finance-team`, which is `team:` (OKF §7).",
  checkFile: eachConcept((concept, fm, { report }) => {
    const problem = reporter(report, concept)
    for (const { value, path } of actorsOf(fm)) {
      if (!value.startsWith("human:") || !isActor(value)) continue
      const id = value.slice("human:".length)
      if (!looksLikeGroup(id)) continue
      problem(
        path,
        `${show(value)} looks like a group, but \`human:\` is for one person. Name the person, or use ${show(`team:${groupId(id)}`)}.${
          path[0] === "verified" ? " A `team:` check counts as machine-confirmed." : ""
        }`,
      )
    }
  }),
}
