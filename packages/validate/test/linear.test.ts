import {
  linearRegExp,
  MAX_DEPTH,
  MAX_LOOKAROUNDS,
  MAX_STATES,
  UnsupportedPatternError,
} from "../src/linear.js"

/**
 * Sticky (`uy`) code-point oracle: tests whether `pattern` matches anywhere in
 * `input` starting at a Unicode code-point boundary. Plain `RegExp(p, "u").test`
 * is avoided because V8 has spec bugs on astral characters (e.g.
 * `/[^a]$/u.test("😀")` returns `false` and `/\B/u.exec("a😀a")` matches inside
 * the surrogate pair).
 */
function stickyOracle(pattern: string, input: string): boolean {
  const re = new RegExp(pattern, "uy")
  let index = 0
  while (true) {
    re.lastIndex = index
    if (re.test(input)) return true
    if (index >= input.length) return false
    const cp = input.codePointAt(index) as number
    index += cp > 0xffff ? 2 : 1
  }
}

describe("linearRegExp", () => {
  it("matches ordinary patterns, including slugs, Unicode properties, and escapes", () => {
    const cases: [string, string, boolean][] = [
      ["^[a-z0-9]+(?:-[a-z0-9]+)*$", "hello-world-123", true],
      ["^[a-z0-9]+(?:-[a-z0-9]+)*$", "hello--world", false],
      ["^[\\p{L}\\p{N}]+(?:-[\\p{L}\\p{N}]+)*$", "café-42-東京", true],
      ["^[\\p{L}\\p{N}]+(?:-[\\p{L}\\p{N}]+)*$", "café--42", false],
      ["^\\p{Script=Latin}+$", "résumé", true],
      ["^\\p{Script=Latin}+$", "東京", false],
      ["^(\\d{4})-(\\d{2})-(\\d{2})$", "2026-06-30", true],
      ["^([a-zA-Z0-9_-]+\\.)*[a-zA-Z0-9_-]+$", "a.b.acme-1.example", true],
      ["^\\x41\\u0042\\u{1F600}\\cA\\0$", "AB😀\x01\0", true],
      ["\\ud83d\\ude00", "😀", true],
      ["^a.b$", "a\rb", false],
      ["^\\s+$", "\u00a0", true],
      ["[\\b]", "\b", true],
      ["[a\\]b]", "]", true],
      ["[a\\\\]", "\\", true],
      ["[]", "a", false],
      ["[^]", "\n", true],
      ["[^]", "😀", true],
      ["\\bfoo\\b", "a foo b", true],
      ["\\bfoo\\b", "afoobar", false],
      ["\\Bfoo\\B", "afoobar", true],
      ["^(?:(?<x>a)|(?<y>b))+$", "aba", true],
      ["a{0,0}b", "b", true],
      ["(?:){999999}a", "a", true],
    ]
    for (const [pattern, input, expected] of cases) {
      expect(linearRegExp(pattern).test(input), `${pattern} on ${JSON.stringify(input)}`).toBe(
        expected,
      )
    }
  })

  it("supports positive, negative, nested, and repeated lookarounds", () => {
    const cases: [string, string, boolean][] = [
      ["^(?=.*[A-Z])(?=.*\\d).{4,}$", "Ab12", true],
      ["^(?=.*[A-Z])(?=.*\\d).{4,}$", "abcd", false],
      ["^(?!admin$)[a-z]+$", "user", true],
      ["^(?!admin$)[a-z]+$", "admin", false],
      ["(?<=foo)bar", "foobar", true],
      ["(?<=foo)bar", "bazbar", false],
      ["(?<!foo)bar", "bazbar", true],
      ["(?<!foo)bar", "foobar", false],
      ["(?=a(?=b))", "ab", true],
      ["(?=a(?=b))", "ac", false],
      ["(?=(?<!x)a)", "ya", true],
      ["(?=(?<!x)a)", "xa", false],
      ["(?<=a(?<=ba))c", "bac", true],
      ["(?<=a(?<=ba))c", "ac", false],
      ["(?:(?=a))*b", "b", true],
      ["(?:(?=a))+a", "a", true],
      ["(?:(?=a))+b", "ab", false],
      ["(?=a$)", "ba", true],
      ["(?<!^a)b", "ab", false],
      ["(?<!^a)b", "cab", true],
    ]
    for (const [pattern, input, expected] of cases) {
      expect(linearRegExp(pattern).test(input), `${pattern} on ${JSON.stringify(input)}`).toBe(
        expected,
      )
      expect(stickyOracle(pattern, input), `oracle ${pattern}`).toBe(expected)
    }

    // Memoized lookarounds compile once even inside a bounded repetition.
    expect(linearRegExp("^((?=a)a){2400}$").test("a".repeat(2400))).toBe(true)
    expect(() => linearRegExp("^((?=a)a){2500}$")).toThrow(UnsupportedPatternError)
  })

  it("matches astral characters per the spec, avoiding V8's plain .test() bugs", () => {
    expect(linearRegExp("[^a]$").test("😀")).toBe(true)
    expect(stickyOracle("[^a]$", "😀")).toBe(true)
    expect(linearRegExp("^a\\Ba$").test("a😀a")).toBe(false)
    expect(linearRegExp("(?<=a)\\B(?=😀)").test("a😀")).toBe(false)
    expect(stickyOracle("(?<=a)\\B(?=😀)", "a😀")).toBe(false)
  })

  it("evaluates catastrophic backtracking patterns in linear time", () => {
    const cases: [string, string][] = [
      ["^(a+)+$", `${"a".repeat(1_000)}!`],
      ["^(a|a)*$", `${"a".repeat(1_000)}!`],
      ["a+a+b", `${"a".repeat(2_000)}!`],
      ["(.*a){10}b", `${"a".repeat(2_000)}!`],
    ]
    for (const [pattern, input] of cases) {
      const matcher = linearRegExp(pattern)
      const start = performance.now()
      expect(matcher.test(input), pattern).toBe(false)
      expect(performance.now() - start, pattern).toBeLessThan(200)
    }
  })

  it("refuses backreferences, inline flags, deep nesting, and oversized state graphs", () => {
    expect(() => linearRegExp("^(a)\\1$")).toThrow(UnsupportedPatternError)
    expect(() => linearRegExp("^(?<x>a)\\k<x>$")).toThrow(UnsupportedPatternError)
    const runtimeSupportsInlineFlags = (() => {
      try {
        const probe = "(?i:a)"
        new RegExp(probe, "u")
        return true
      } catch {
        return false
      }
    })()
    const inlineError = runtimeSupportsInlineFlags ? UnsupportedPatternError : SyntaxError
    expect(() => linearRegExp("(?i:abc)")).toThrow(inlineError)
    expect(() => linearRegExp("(?-i:abc)")).toThrow(inlineError)
    expect(() => linearRegExp("(?m:^a)")).toThrow(inlineError)
    expect(() => linearRegExp("(?s:a.b)")).toThrow(inlineError)

    const atLimit = `${"(".repeat(MAX_DEPTH)}a${")".repeat(MAX_DEPTH)}`
    expect(linearRegExp(atLimit).test("a")).toBe(true)
    const tooDeep = `${"(".repeat(MAX_DEPTH + 1)}a${")".repeat(MAX_DEPTH + 1)}`
    expect(() => linearRegExp(tooDeep)).toThrow(UnsupportedPatternError)
    const hugeDepth = `${"(".repeat(10_000)}a${")".repeat(10_000)}`
    expect(() => linearRegExp(hugeDepth)).toThrow(UnsupportedPatternError)

    expect(linearRegExp(`a{${MAX_STATES - 1}}`).test("a".repeat(MAX_STATES - 1))).toBe(true)
    expect(() => linearRegExp(`a{${MAX_STATES + 1}}`)).toThrow(UnsupportedPatternError)

    // Repeated empty alternation branches and empty groups are bounded by MAX_WORK.
    const start = performance.now()
    expect(() => linearRegExp(`^(?:${"|".repeat(5_000)}a){1600}$`)).toThrow(UnsupportedPatternError)
    expect(() => linearRegExp(`(?:${"(?:)".repeat(50_000)}a){2400}`)).toThrow(
      UnsupportedPatternError,
    )
    expect(performance.now() - start).toBeLessThan(200)

    // Distinct lookarounds are capped to bound per-pass memory and scan count.
    expect(linearRegExp("(?=a)".repeat(MAX_LOOKAROUNDS)).test("a")).toBe(true)
    expect(() => linearRegExp("(?=a)".repeat(MAX_LOOKAROUNDS + 1))).toThrow(UnsupportedPatternError)
  })

  it("delegates syntax errors to the runtime RegExp", () => {
    for (const bad of ["[", "(", "a{5,3}", "^*"]) {
      expect(() => linearRegExp(bad), bad).toThrow(SyntaxError)
    }
  })

  it("agrees with the sticky code-point oracle on seeded random patterns and strings", () => {
    // Mulberry32 deterministic PRNG so CI is completely reproducible.
    let state = 0x5eed130
    const next = () => {
      state = (state + 0x6d2b79f5) | 0
      let t = Math.imul(state ^ (state >>> 15), 1 | state)
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
    const pick = <T>(items: readonly T[]): T => items[Math.floor(next() * items.length)] as T

    const atoms = [
      "a",
      "b",
      "-",
      ".",
      "\\d",
      "\\w",
      "\\s",
      "\\p{L}",
      "\\p{N}",
      "[ab]",
      "[^a]",
      "😀",
      "^",
      "$",
      "\\b",
      "\\B",
    ]
    const quants = ["", "", "", "*", "+", "?", "{0,2}", "{1,2}", "*?", "+?", "??"]
    const alphabet = ["a", "b", "1", "-", " ", "\n", "é", "😀"]

    const genExpr = (depth: number): string => {
      const branches = next() < 0.25 && depth < 3 ? 2 : 1
      const parts: string[] = []
      for (let b = 0; b < branches; b++) {
        const len = 1 + Math.floor(next() * 3)
        let seq = ""
        for (let i = 0; i < len; i++) {
          let term: string
          const r = next()
          if (depth < 2 && r < 0.22) {
            const prefix = pick(["(?:", "(?=", "(?!", "(?<=", "(?<!"])
            term = `${prefix}${genExpr(depth + 1)})`
            // Lookarounds cannot be quantified directly in `u` mode.
            if (prefix === "(?:") term += pick(quants)
          } else {
            term = pick(atoms)
            if (term !== "^" && term !== "$" && term !== "\\b" && term !== "\\B") {
              term += pick(quants)
            }
          }
          seq += term
        }
        parts.push(seq)
      }
      return parts.join("|")
    }

    const genString = (): string => {
      const len = Math.floor(next() * 7)
      let out = ""
      for (let i = 0; i < len; i++) out += pick(alphabet)
      return out
    }

    let checks = 0
    for (let i = 0; i < 400; i++) {
      const pattern = genExpr(0)
      const matcher = linearRegExp(pattern)
      for (let j = 0; j < 20; j++) {
        const input = genString()
        expect(matcher.test(input), `/${pattern}/u on ${JSON.stringify(input)}`).toBe(
          stickyOracle(pattern, input),
        )
        checks++
      }
    }
    expect(checks).toBe(8_000)
  })
})
