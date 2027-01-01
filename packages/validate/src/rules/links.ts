import {
  type Concept,
  globMatcher,
  isExternal,
  isRecord,
  type KeyPath,
  linkPath,
} from "@okforest/okf"
import type { CheckContext, Rule, RuleOptions } from "../types.js"
import { at, isOkf03, show } from "../util.js"

/** A path that says where it starts: `/…`, `./…`, or `../…`. */
const EXPLICIT = /^(?:\/|\.\.?\/)/

/**
 * Path-valued frontmatter fields (OKF §6.2): those written explicitly as
 * `/…`, `./…`, or `../…`, and under OKF 0.3 a bare one too, which resolves
 * from the concept's folder. Under 0.2 a bare `skills/run.md` is ambiguous
 * (Google's 0.2 samples wrote bundle-root paths that way, which 0.3 lets a
 * 0.2 bundle keep, §12.1), so it's left alone. A `sources[].resource` may be
 * a scope descriptor rather than a path (§5.1), so a bare one is only `maybe`
 * a path; a URL (`https:…`, or `//host/…`) is never one.
 */
function pathFields(
  concept: Concept,
  okf03: boolean,
): { value: string; path: KeyPath; maybe?: boolean }[] {
  const fm = concept.frontmatter ?? {}
  const fields: { value: unknown; path: KeyPath; bare: boolean; maybe?: boolean }[] = [
    { value: fm.resource, path: ["resource"], bare: okf03 },
    { value: fm.computation, path: ["computation"], bare: okf03 },
    { value: fm.superseded_by, path: ["superseded_by"], bare: okf03 },
  ]
  for (const key of ["executor", "attester"]) {
    const value = fm[key]
    if (isRecord(value)) {
      fields.push({ value: value.resource, path: [key, "resource"], bare: okf03 })
    }
  }
  if (Array.isArray(fm.sources)) {
    fm.sources.forEach((source, i) => {
      if (!isRecord(source)) return
      const maybe = typeof source.resource === "string" && !EXPLICIT.test(source.resource)
      fields.push({ value: source.resource, path: ["sources", i, "resource"], bare: okf03, maybe })
    })
  }
  return fields.filter(
    (f): f is typeof f & { value: string } =>
      typeof f.value === "string" &&
      !isExternal(f.value.trim()) &&
      (EXPLICIT.test(f.value) || (f.bare && f.value.trim() !== "")),
  )
}

interface Paths {
  files: ReadonlySet<string>
  /** Files and directories. */
  all: ReadonlySet<string>
}

/** Each outline's paths as sets: built once a run. */
const pathSets = new WeakMap<CheckContext["outline"], Paths>()

function pathsOf(outline: CheckContext["outline"]): Paths {
  let paths = pathSets.get(outline)
  if (!paths) {
    const files = new Set<string>(outline.files)
    const set = new Set(files)
    for (const file of outline.files) {
      for (let i = file.indexOf("/"); i !== -1; i = file.indexOf("/", i + 1)) {
        set.add(file.slice(0, i))
      }
    }
    paths = { files, all: set }
    pathSets.set(outline, paths)
  }
  return paths
}

/** Resolve an explicit path field the same way as a body link. */
function resolveField(
  concept: Concept,
  value: string,
  paths: ReadonlySet<string>,
): "ok" | "missing" | "outside" {
  const target = linkPath(value)
  const base = target.startsWith("/") ? [] : concept.path.split("/").slice(0, -1)
  const parts = [...base]
  for (const segment of target.split("/")) {
    if (segment === "" || segment === ".") continue
    if (segment === "..") {
      if (parts.length === 0) return "outside"
      parts.pop()
    } else {
      parts.push(segment)
    }
  }
  const resolved = parts.join("/")
  return resolved === "" || paths.has(resolved) ? "ok" : "missing"
}

/** A link as `allow` compares it: its path, with each `folder/..` taken out, so
 * `apps/**` never covers `apps/../secret.md`. */
function plainLink(link: string): string {
  const path = linkPath(link)
  const out: string[] = []
  const segments = path.split("/")
  segments.forEach((segment, i) => {
    const inFolder = out.length > 0 && out.at(-1) !== ".."
    if (segment === ".." && inFolder) out.pop()
    else if (segment === "..") out.push(segment)
    else if (segment !== "" && segment !== ".") out.push(segment)
    // What ends at a folder keeps its `/`, which `folder/` matches. `../..` is as written.
    const last = i === segments.length - 1
    const back = segment === ".." && inFolder && out.length > 0 && out.at(-1) !== ".."
    if (last && (segment === "" || segment === "." || back)) out.push("")
  })
  return `${path.startsWith("/") ? "/" : ""}${out.join("/")}`
}

const allowMatchers = new WeakMap<RuleOptions, (link: string) => boolean>()

/** Whether a link matches one of the globs a tree allows, as links are
 * written: one starting with `/` is from the tree's root, and matches only a
 * glob that does too, or that starts with `**`. */
function allowedBy(options: RuleOptions): (link: string) => boolean {
  let allowed = allowMatchers.get(options)
  if (!allowed) {
    const globs = (options.allow ?? []).map((glob) => ({
      rooted: glob.startsWith("/"),
      anywhere: glob.startsWith("**"),
      matches: globMatcher(glob),
    }))
    allowed = (link) => {
      if (globs.length === 0) return false
      const plain = plainLink(link)
      const rooted = plain.startsWith("/")
      const path = rooted ? plain.slice(1) : plain
      return globs.some((glob) => (glob.anywhere || glob.rooted === rooted) && glob.matches(path))
    }
    allowMatchers.set(options, allowed)
  }
  return allowed
}

/** OKF §6.1: consumers tolerate broken links, so this is a warning, never an error. */
export const brokenLink: Rule = {
  id: "okf/broken-link",
  severity: "warning",
  description:
    "Links within the tree point at files that exist (a warning: OKF says never reject a bundle for broken links, §6.1, §11).",
  options: { allow: "globs" },
  checkFile(file, context) {
    const { outline, options, report } = context
    const allowed = allowedBy(options)
    for (const link of file.links) {
      if (link.kind !== "internal" || link.exists || allowed(link.target)) continue
      report({
        file: link.from,
        line: link.line,
        column: link.column,
        message: link.outside
          ? `${show(link.target)} climbs above the tree root.`
          : `${show(link.target)} does not exist in this tree${
              link.resolved && link.resolved !== link.target
                ? ` (looked for ${show(link.resolved)})`
                : ""
            }.`,
      })
    }
    if (file.kind !== "concept") return
    const paths = pathsOf(outline)
    for (const { value, path, maybe } of pathFields(file, isOkf03(context))) {
      const result = resolveField(file, value, paths.all)
      if (result === "ok" || allowed(value)) continue
      // OKF 0.3 resolves a bare path from the concept's folder; one written
      // from the tree's root, as 0.2's examples did, needs its leading `/`.
      // Only a file there shows that what may be a descriptor is a path: a
      // word such as `policies` could match a directory by chance.
      const fromRoot =
        result === "missing" &&
        !EXPLICIT.test(value) &&
        resolveField(file, `/${value.trim()}`, maybe ? paths.files : paths.all) === "ok"
      if (maybe && !fromRoot) continue
      report({
        file: file.path,
        ...at(file, path),
        message:
          result === "outside"
            ? `${show(value)} climbs above the tree root.`
            : fromRoot
              ? `${show(value)} does not exist from this concept's folder, where OKF 0.3 resolves a path without a leading \`/\`; from the tree's root, write ${show(`/${value}`)}.`
              : `${show(value)} does not exist in this tree.`,
      })
    }
  },
}

/** OKF §5.1: a footnote label is the join key into `sources[].id`. */
export const footnoteSource: Rule = {
  id: "okf/footnote-source",
  severity: "warning",
  description:
    "In a concept that has `sources` with `id`s, every footnote label matches one of them (OKF §5.1 per-claim attribution).",
  checkFile(concept, { report }) {
    if (concept.kind !== "concept") return
    const ids = new Set(concept.sources.flatMap((s) => (s.id ? [s.id] : [])))
    if (ids.size === 0) return
    for (const footnote of concept.footnotes) {
      if (ids.has(footnote.label)) continue
      report({
        file: concept.path,
        line: footnote.line,
        column: footnote.column,
        message: `Footnote [^${footnote.label}] matches no \`sources\` id (${[...ids].map((id) => `\`${id}\``).join(", ")}).`,
      })
    }
  },
}
