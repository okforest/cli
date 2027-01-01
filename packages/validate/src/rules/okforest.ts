import {
  editDistance,
  type KeyPath,
  LATEST_OKF_VERSION,
  okfVersionAtLeast,
  parseOkfVersion,
  SETTINGS_PATH,
  visit,
} from "@okforest/okf"
import type { Report, Rule } from "../types.js"
import { at, describeType, show, slugify } from "../util.js"

/** Lowercase letters, digits, hyphens, and underscores, starting with a
 * letter or digit: `monthly-churn`, and `n_day_active_users`, named after a
 * table. */
const SLUG = /^[a-z0-9][a-z0-9_-]*$/

/** How to move a tree to the current version, step by step. */
const UPGRADE = "https://www.okforest.ai/docs/guides/upgrade-to-okf-0-3/"

/**
 * An OKForest convention, not OKF's: OKF doesn't ask a bundle to move to a
 * newer version, and a consumer reads one it doesn't know best-effort
 * (§12). A tree behind the current version is told so, to move when it's
 * ready; one ahead of this validator is told to update it, since its own
 * version's rules aren't the ones checked.
 */
export const okfVersionCurrent: Rule = {
  id: "okforest/okf-version-current",
  severity: "warning",
  description: `The tree declares the current OKF version, ${LATEST_OKF_VERSION}: one behind it should move when ready, and one ahead of this validator needs a newer one.`,
  checkFile(root, { report }) {
    if (root.path !== "index.md") return
    const value = root.frontmatter?.okf_version
    const version = parseOkfVersion(value)
    if (!version) return
    const declared = `${version.major}.${version.minor}`
    if (declared === LATEST_OKF_VERSION) return
    report({
      file: root.path,
      ...at(root, ["okf_version"]),
      message: okfVersionAtLeast(value, LATEST_OKF_VERSION)
        ? `This tree declares OKF ${declared}, newer than this validator knows (${LATEST_OKF_VERSION}), so it's checked by ${LATEST_OKF_VERSION}'s rules: update okforest, or okforest/validate-action.`
        : `This tree declares OKF ${declared}; ${LATEST_OKF_VERSION} is current. Move when you're ready: declare \`okf_version: "${LATEST_OKF_VERSION}"\` and fix what's then reported (how: ${UPGRADE}).`,
    })
  },
}

/** Lowercase-hyphen slugs: punctuated slugs produce broken URL variants when
 * bundles are published on the web. */
export const slug: Rule = {
  id: "okforest/slug",
  severity: "warning",
  description:
    "File and directory names of concepts are slugs: lowercase letters, digits, hyphens, and underscores.",
  checkFile(file, context) {
    // Under OKF 0.3 a file without a `type` isn't a concept (a README).
    if (file.kind !== "concept") return
    const { report } = context
    const stem = (file.path.split("/").at(-1) as string).slice(0, -".md".length)
    if (!SLUG.test(stem)) report({ file: file.path, message: notSlug(stem, "File name") })
  },
  // The directories holding the tree's markdown.
  checkTree({ outline, report }) {
    const directories = new Set<string>()
    for (const path of outline.markdown) {
      const segments = path.split("/")
      for (let i = 1; i < segments.length; i++) directories.add(segments.slice(0, i).join("/"))
    }
    for (const directory of [...directories].sort()) {
      const name = directory.slice(directory.lastIndexOf("/") + 1)
      if (!SLUG.test(name))
        report({ file: `${directory}/`, message: notSlug(name, "Directory name") })
    }
  },
}

function notSlug(name: string, what: string): string {
  // The name's own underscores are kept; anything else becomes a hyphen.
  const suggestion = name
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, "-")
    .replace(/^[-_]+|-+$/g, "")
  return (
    `${what} ${show(name)} is not a slug: use lowercase letters, digits, hyphens, and underscores` +
    (suggestion && suggestion !== name ? ` (e.g. ${show(suggestion)}).` : ".")
  )
}

// Each stops where another of its kind opens, so a line of openings that never
// close is read once, not once for each of them.
const TEXT_PLACEHOLDERS: { pattern: RegExp; what: string }[] = [
  { pattern: /\{\{[^{}\n]*\}\}/g, what: "template placeholder" },
  { pattern: /\{%[^%\n]*%\}/g, what: "template tag" },
  { pattern: /\$\{(?:[^}$\n]|\$(?!\{))*\}/g, what: "template placeholder" },
  {
    pattern:
      /\[(?:INSERT|TODO|TBD|PLACEHOLDER|YOUR)\b(?:[^\][\n]|\[(?!(?:INSERT|TODO|TBD|PLACEHOLDER|YOUR)\b))*\]/g,
    what: "placeholder",
  },
]

// HTML elements a concept may legitimately use inline; any other `<word>`
// tag is almost certainly an unrendered placeholder such as `<concept>`.
const HTML_ELEMENTS = new Set(
  (
    "a abbr address area article aside audio b base bdi bdo blockquote body br button canvas caption " +
    "cite code col colgroup data datalist dd del details dfn dialog div dl dt em embed fieldset " +
    "figcaption figure footer form h1 h2 h3 h4 h5 h6 head header hgroup hr html i iframe img input ins " +
    "kbd label legend li link main map mark menu meta meter nav noscript object ol optgroup option " +
    "output p picture pre progress q rp rt ruby s samp script search section select slot small source " +
    "span strong style sub summary sup table tbody td template textarea tfoot th thead time title tr " +
    "track u ul var video wbr svg math center font tt strike big"
  ).split(" "),
)
// One way to read each character: overlapping whitespace took seconds to fail.
const TAG = /^<([a-zA-Z][\w-]*)(?:\s[^<>="']*)?\/?>$/

/** Unrendered template placeholders and example paths in concept bodies,
 * which web crawlers follow as real links. Code is never checked. */
export const placeholder: Rule = {
  id: "okforest/placeholder",
  severity: "warning",
  description:
    "Bodies contain no unrendered template placeholders (`{{name}}`, `<concept>`, `[INSERT ...]`) or example link paths (`path/to/...`).",
  checkFile(file, { report }) {
    visit(file.ast, (node) => {
      const start = node.position?.start
      if (!start) return
      if (node.type === "text") {
        for (const { pattern, what } of TEXT_PLACEHOLDERS) {
          const position = positionsIn(node.value, start)
          for (const match of node.value.matchAll(pattern)) {
            report({
              file: file.path,
              ...position(match.index),
              message: `Unrendered ${what} ${show(match[0])}.`,
            })
          }
        }
      } else if (node.type === "html") {
        const tag = TAG.exec(node.value.trim())
        if (tag && !HTML_ELEMENTS.has((tag[1] as string).toLowerCase())) {
          report({
            file: file.path,
            line: start.line,
            column: start.column,
            message: `Unrendered placeholder ${show(node.value.trim())}.`,
          })
        }
      } else if (node.type === "link" || node.type === "image") {
        if (/\{\{|\}\}|%7b%7b|[<>]|(?:^|\/)path\/to\//i.test(node.url)) {
          report({
            file: file.path,
            line: start.line,
            column: start.column,
            message: `Link to a placeholder or example path ${show(node.url)}.`,
          })
        }
      }
    })
  },
}

/** Obsidian-style `[[wikilinks]]` render as literal text in OKF consumers. */
export const wikilink: Rule = {
  id: "okforest/wikilink",
  severity: "warning",
  description: "Concepts link with standard markdown links, not `[[wikilinks]]` (OKF §6.1).",
  checkFile(file, { report }) {
    visit(file.ast, (node) => {
      if (node.type !== "text" || !node.position) return
      const position = positionsIn(node.value, node.position.start)
      for (const match of node.value.matchAll(/\[\[([^[\]\n]+)\]\]/g)) {
        report({
          file: file.path,
          ...position(match.index),
          message: `${show(match[0])} is a wikilink, not an OKF link: write \`[${match[1]}](${slugify(match[1] as string) || "concept"}.md)\` with the concept's path.`,
        })
      }
    })
  },
}

/** Finds the line and column of indexes within a text node starting at
 * `start`, given in order: it reads on from the last one's line, so a text
 * with thousands of matches is read once. */
function positionsIn(value: string, start: { line: number; column: number }) {
  let line = start.line
  let lineStart = 0
  let newline = value.indexOf("\n")
  return (index: number) => {
    while (newline !== -1 && newline < index) {
      line++
      lineStart = newline + 1
      newline = value.indexOf("\n", lineStart)
    }
    return { line, column: index - lineStart + (lineStart === 0 ? start.column : 1) }
  }
}

/** Where Claude Code alone reads an agent's instructions. */
const CLAUDE_MD = "CLAUDE.md"

/** Where agents of every provider read them (https://agents.md/). */
const AGENTS_MD = "AGENTS.md"

/** Agents' instructions in `AGENTS.md`, the open convention, which Claude
 * Code also reads since 2.1.277; a `CLAUDE.md` speaks only to Claude Code. */
export const claudeMd: Rule = {
  id: "okforest/claude-md",
  severity: "warning",
  description:
    "Instructions for AI agents are in `AGENTS.md`, which agents of every provider read (Claude Code too, since 2.1.277), not `CLAUDE.md`, which only Claude Code reads.",
  checkTree({ outline, report }) {
    const files = new Set(outline.files)
    for (const path of outline.files) {
      const name = path.slice(path.lastIndexOf("/") + 1)
      if (name !== CLAUDE_MD) continue
      const beside = `${path.slice(0, -CLAUDE_MD.length)}${AGENTS_MD}`
      report({
        file: path,
        line: 1,
        column: 1,
        message: files.has(beside)
          ? `Move what \`${CLAUDE_MD}\` says into the \`${AGENTS_MD}\` beside it, and delete it: agents of every provider read \`${AGENTS_MD}\`, Claude Code too since 2.1.277, while only Claude Code reads \`${CLAUDE_MD}\`.`
          : `Rename \`${CLAUDE_MD}\` to \`${AGENTS_MD}\`: agents of every provider read \`${AGENTS_MD}\`, Claude Code too since 2.1.277, while only Claude Code reads \`${CLAUDE_MD}\`.`,
      })
    }
  },
}

/** Only the `.yaml` spelling is read; a `.yml` file would be ignored without
 * a word. */
const MISSPELLED_SETTINGS_PATH = ".okforest/settings.yml"

const LIMITS = { name: 100, description: 4000 } as const

/** `.okforest/settings.yaml` (an OKForest convention): well-formed optional
 * settings, under the one name OKForest reads. */
export const settingsFile: Rule = {
  id: "okforest/settings",
  severity: "error",
  description:
    "`.okforest/settings.yaml` (spelled `.yaml`) holds well-formed settings: a `name` of up to 100 characters, a `description` of up to 4,000, `ignore` globs, and `rules` with the severities they may have.",
  checkTree({ outline, ruleSettings, report }) {
    if (outline.files.includes(MISSPELLED_SETTINGS_PATH)) {
      report({
        file: MISSPELLED_SETTINGS_PATH,
        line: 1,
        column: 1,
        message: `Rename \`${MISSPELLED_SETTINGS_PATH}\` to \`${SETTINGS_PATH}\`: only the \`.yaml\` name is read, so these settings are ignored.`,
      })
    }
    const settings = outline.settings
    if (!settings) return
    const problem = (path: KeyPath, message: string) =>
      report({
        file: settings.path,
        ...(settings.locate(path) ?? { line: 1, column: 1 }),
        message,
      } satisfies Report)
    if (settings.error) {
      report({ file: settings.path, ...settings.error })
      return
    }
    const data = settings.data ?? {}
    for (const [key, limit] of Object.entries(LIMITS)) {
      const value = data[key]
      if (value === undefined) continue
      if (typeof value !== "string") {
        problem([key], `\`${key}\` must be text (got ${describeType(value)}).`)
      } else if (value.trim() === "") {
        problem([key], `\`${key}\` is blank: write it, or remove the setting.`)
      } else if ([...value].length > limit) {
        problem(
          [key],
          `\`${key}\` is ${[...value].length.toLocaleString("en-US")} characters; the limit is ${limit.toLocaleString("en-US")}.`,
        )
      }
    }
    if (data.ignore !== undefined) {
      if (!Array.isArray(data.ignore)) {
        problem(["ignore"], "`ignore` must be a list of globs relative to the bundle root.")
      } else {
        data.ignore.forEach((glob, i) => {
          if (typeof glob !== "string" || glob.trim() === "")
            problem(["ignore", i], "Each `ignore` entry must be a glob string.")
        })
      }
    }
    for (const { unknown, path, message } of ruleSettings.problems) {
      if (!unknown) problem(path, message)
    }
  },
}

/** The settings `.okforest/settings.yaml` may hold (docs: /docs/settings/;
 * kept in step with `schemas/settings.schema.json` by a test). */
export const SETTINGS_KEYS: readonly string[] = ["name", "description", "ignore", "rules"]

/** Settings OKForest doesn't know are ignored, so a misspelled key loses its
 * setting without a word; this says so. A warning: a newer OKForest may know
 * keys an older one doesn't. */
export const settingsKeys: Rule = {
  id: "okforest/settings-keys",
  severity: "warning",
  description:
    "`.okforest/settings.yaml` uses only the settings, rules, and options OKForest knows; others, such as a misspelled key, are ignored.",
  checkTree({ outline, ruleSettings, report }) {
    const settings = outline.settings
    if (!settings?.data) return
    for (const { unknown, path, message } of ruleSettings.problems) {
      if (!unknown) continue
      report({
        file: settings.path,
        ...(settings.locate(path) ?? { line: 1, column: 1 }),
        message,
      })
    }
    const listed = SETTINGS_KEYS.map((k) => `\`${k}\``).join(", ")
    for (const key of Object.keys(settings.data)) {
      if (SETTINGS_KEYS.includes(key)) continue
      const near = SETTINGS_KEYS.find((k) => editDistance(key, k, 2) <= 2)
      report({
        file: settings.path,
        ...(settings.locate([key]) ?? { line: 1, column: 1 }),
        message: near
          ? `Unknown setting \`${key}\`: did you mean \`${near}\`? Unknown settings are ignored.`
          : `Unknown setting \`${key}\`, ignored. The settings are ${listed}.`,
      })
    }
  },
}
