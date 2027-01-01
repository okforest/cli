import type { Rule } from "../types.js"
import { show } from "../util.js"
import { actorsOf, eachConcept, isActor, reporter } from "./fields.js"

/** What a group's name ends in. `crew`, `council`, and `board` aren't here:
 * they're surnames too. */
const GROUP = /^(?:team|group|panel|committee|department|dept|squad)s?$/

/** What a person's role on a team ends in: `team-lead`. */
const ROLE = /^(?:lead|leader|manager|member|head)$/

/** Whether an actor's ID reads as a group's name: `finance-team`, or
 * `team-finance`. What follows an `@` is where it is, not what it's called. */
function looksLikeGroup(id: string): boolean {
  const words = id
    .replace(/@.*$/, "")
    .replace(/(\p{Ll})(\p{Lu})/gu, "$1 $2")
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
  const last = words.at(-1) ?? ""
  return GROUP.test(last) || (words[0] === "team" && !ROLE.test(last))
}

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
        `${show(value)} looks like a group, but \`human:\` is for one person. Name the person, or use ${show(`team:${id}`)}.${
          path[0] === "verified" ? " A `team:` check counts as machine-confirmed." : ""
        }`,
      )
    }
  }),
}
