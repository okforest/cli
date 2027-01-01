/** Bundle-relative POSIX path helpers. No `node:path`: this runs in browsers and Workers. */

/** Directory of a bundle-relative path (`""` for the root). */
export function dirname(path: string): string {
  const slash = path.lastIndexOf("/")
  return slash === -1 ? "" : path.slice(0, slash)
}

export function basename(path: string): string {
  return path.slice(path.lastIndexOf("/") + 1)
}

/**
 * Join and normalize path segments, resolving `.` and `..`. Returns
 * `undefined` when the result would climb above the root.
 */
export function normalize(...parts: string[]): string | undefined {
  const out: string[] = []
  for (const segment of parts.join("/").split("/")) {
    if (segment === "" || segment === ".") continue
    if (segment === "..") {
      if (out.length === 0) return undefined
      out.pop()
    } else {
      out.push(segment)
    }
  }
  return out.join("/")
}

/** A URL scheme (`https:`, `mailto:`) or protocol-relative (`//host`) destination. */
export function isExternal(target: string): boolean {
  return /^[a-z][a-z0-9+.-]*:/i.test(target) || target.startsWith("//")
}

/** The path in a link, or in a frontmatter field that holds one: trimmed,
 * without its `?query` or `#heading`, and percent-decoded. */
export function linkPath(target: string): string {
  const path = target.trim().replace(/[?#].*$/s, "")
  try {
    return decodeURIComponent(path)
  } catch {
    // Keep malformed percent-encoding as written.
    return path
  }
}

/** One step of a glob: a character as it is, or what a wildcard may cover. */
type GlobStep = { char: string } | "one" | "segment" | "anything" | "folders"

function globSteps(glob: string): GlobStep[] {
  const pattern = glob.replace(/^\.?\//, "").replace(/\/$/, "/**")
  const steps: GlobStep[] = []
  for (let i = 0; i < pattern.length; i++) {
    const char = pattern[i] as string
    if (char === "*" && pattern[i + 1] === "*") {
      const slash = pattern[i + 2] === "/"
      steps.push(slash ? "folders" : "anything")
      i += slash ? 2 : 1
    } else {
      steps.push(char === "*" ? "segment" : char === "?" ? "one" : { char })
    }
  }
  return steps
}

/**
 * Whether paths match a glob, relative to the tree root: `*` and `?` stay
 * within one path segment, `**` crosses segments, and a trailing `/` matches
 * everything under a directory. It takes time proportional to the glob's
 * length times the path's, whatever the glob, since a tree's settings may
 * hold anything: a regular expression can take exponential time.
 */
export function globMatcher(glob: string): (path: string) => boolean {
  const steps = globSteps(glob)
  return (path) => {
    // Where in the path the steps so far could end.
    let ends: boolean[] = Array.from({ length: path.length + 1 }, (_, at) => at === 0)
    for (const step of steps) {
      const next: boolean[] = []
      // Whether the steps so far could end anywhere before here.
      let before = false
      for (let at = 0; at <= path.length; at++) {
        const here = ends[at] === true
        const last = path[at - 1]
        if (step === "anything") next.push(here || before)
        else if (step === "folders") next.push(here || (before && last === "/"))
        else if (step === "segment") next.push(here || (next[at - 1] === true && last !== "/"))
        else if (step === "one") next.push(ends[at - 1] === true && last !== "/")
        else next.push(ends[at - 1] === true && last === step.char)
        before ||= here
      }
      if (!next.includes(true)) return false
      ends = next
    }
    return ends[path.length] === true
  }
}

/** A glob as a regular expression, which matches what {@link globMatcher}
 * does.
 * @deprecated Use {@link globMatcher}: some globs, such as `**` over and over,
 * make a regular expression that takes exponential time. */
export function globToRegExp(glob: string): RegExp {
  const pattern = glob.replace(/^\.?\//, "").replace(/\/$/, "/**")
  let source = ""
  for (let i = 0; i < pattern.length; i++) {
    const char = pattern[i] as string
    if (char === "*" && pattern[i + 1] === "*") {
      const slash = pattern[i + 2] === "/"
      source += slash ? "(?:.*/)?" : ".*"
      i += slash ? 2 : 1
    } else if (char === "*") {
      source += "[^/]*"
    } else if (char === "?") {
      source += "[^/]"
    } else {
      source += char.replace(/[.+^${}()|[\]\\]/g, "\\$&")
    }
  }
  return new RegExp(`^${source}$`)
}
