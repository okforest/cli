/**
 * Boolean, unanchored, ECMA-262 `u`-flag regular expression matching in
 * `O(states * length)` time, so an untrusted schema's `pattern` or
 * `patternProperties` key can't hang validation via catastrophic backtracking.
 *
 * Syntax validation is delegated to the runtime's own `new RegExp(pattern, "u")`
 * (parsed only, never executed), and single-code-point atoms (character classes,
 * escapes, `\p{...}`) are tested natively against one code point so Unicode
 * property tables never have to be bundled. Lookarounds (`(?=...)`, `(?!...)`,
 * `(?<=...)`, `(?<!...)`) are supported via innermost-first passes (backwards
 * for lookaheads), memoized per AST node. Backreferences, inline flags
 * (`(?i:...)`), deep group nesting, and patterns exceeding the state cap are
 * rejected with {@link UnsupportedPatternError}.
 */

type Node =
  | { k: "atom"; re: RegExp }
  | { k: "seq" | "alt"; of: Node[] }
  | { k: "rep"; of: Node; min: number; max: number }
  | { k: "at"; is: "^" | "$" | "b" | "B" }
  | { k: "look"; of: Node; behind: boolean; not: boolean }

interface State {
  re?: RegExp
  at?: (i: number, text: Text) => boolean
  to: number[]
}

interface Text {
  cps: string[]
  marks: Uint8Array[]
}

interface Program {
  states: State[]
  start: number
  end: number
  back: boolean
}

/** Maximum NFA states across all programs compiled for one pattern. */
export const MAX_STATES = 5_000

/** Maximum NFA emission steps across all programs compiled for one pattern,
 * bounding total edges even when empty alternation branches are repeated. */
export const MAX_WORK = 4 * MAX_STATES

/** Maximum parenthesis nesting depth in one pattern. */
export const MAX_DEPTH = 100

/** Maximum distinct lookarounds in one pattern. */
export const MAX_LOOKAROUNDS = 100

/** A compiled linear-time matcher with the NFA state and expansion-step counts
 * it allocated. */
export interface LinearRegExp {
  test(input: string): boolean
  readonly states: number
  readonly work: number
}

/** A syntactically valid `u`-flag pattern that {@link linearRegExp} refuses to
 * run in linear time (backreferences, inline flags, deep nesting, or too many
 * states). */
export class UnsupportedPatternError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "UnsupportedPatternError"
  }
}

const WORD = /^\w$/

/**
 * Compile an ECMA-262 `u`-flag pattern into a linear-time boolean matcher.
 * Throws `SyntaxError` if the runtime rejects the pattern's syntax, or
 * {@link UnsupportedPatternError} if the pattern uses features or exceeds
 * bounds that aren't supported.
 */
export function linearRegExp(pattern: string): LinearRegExp {
  // Syntax and its errors stay the runtime's own; the RegExp is never run.
  new RegExp(pattern, "u")

  const src = [...pattern]
  const atoms = new Map<string, RegExp>()
  const programs: Program[] = []
  const compiledLooks = new Map<Node, number>()
  let p = 0
  let depth = 0
  let size = 0
  let work = 0
  let lookarounds = 0

  const atom = (source: string): Node => {
    let re = atoms.get(source)
    if (!re) {
      re = new RegExp(`^(?:${source})$`, "u")
      atoms.set(source, re)
    }
    return { k: "atom", re }
  }

  const until = (close: string): string => {
    const from = p
    while (src[p] !== close) p++
    p++
    return src.slice(from, p).join("")
  }

  function alternatives(): Node {
    const of = [sequence()]
    while (src[p] === "|") {
      p++
      of.push(sequence())
    }
    return of.length === 1 ? (of[0] as Node) : { k: "alt", of }
  }

  function sequence(): Node {
    const of: Node[] = []
    while (p < src.length && src[p] !== "|" && src[p] !== ")") {
      of.push(quantified(term()))
    }
    return { k: "seq", of }
  }

  function quantified(of: Node): Node {
    const c = src[p]
    let min = 0
    let max = Number.POSITIVE_INFINITY
    if (c === "*") {
      p++
    } else if (c === "+") {
      min = 1
      p++
    } else if (c === "?") {
      max = 1
      p++
    } else if (c === "{") {
      p++
      const [a, b] = until("}").slice(0, -1).split(",")
      min = Number(a)
      max = b === undefined ? min : b === "" ? Number.POSITIVE_INFINITY : Number(b)
    } else {
      return of
    }
    // Lazy vs greedy does not change whether a match exists.
    if (src[p] === "?") p++
    return { k: "rep", of, min, max }
  }

  function term(): Node {
    const c = src[p++] as string
    if (c === "^" || c === "$") return { k: "at", is: c }
    if (c === "(") {
      if (++depth > MAX_DEPTH) {
        throw new UnsupportedPatternError(`more than ${MAX_DEPTH} nested groups aren't supported`)
      }
      let look: { behind: boolean; not: boolean } | undefined
      if (src[p] === "?") {
        p++
        const a = src[p++]
        if (a === "=" || a === "!") {
          look = { behind: false, not: a === "!" }
        } else if (a === "<" && (src[p] === "=" || src[p] === "!")) {
          look = { behind: true, not: src[p++] === "!" }
        } else if (a === "<") {
          until(">")
        } else if (a !== ":") {
          throw new UnsupportedPatternError("inline flags (`(?i:...)`) aren't supported")
        }
      }
      const of = alternatives()
      p++
      depth--
      return look ? { k: "look", of, ...look } : of
    }
    if (c === "[") {
      const from = p - 1
      while (src[p] !== "]") p += src[p] === "\\" ? 2 : 1
      p++
      return atom(src.slice(from, p).join(""))
    }
    if (c !== "\\") return atom(c)
    const e = src[p++] as string
    if (e === "b" || e === "B") return { k: "at", is: e }
    if (/[1-9k]/.test(e)) {
      throw new UnsupportedPatternError("backreferences aren't supported")
    }
    let text = `\\${e}`
    if (/[pP]/.test(e)) {
      text += until("}")
    } else if (e === "c") {
      text += src[p++] as string
    } else if (e === "x") {
      text += src.slice(p, p + 2).join("")
      p += 2
    } else if (e === "u") {
      if (src[p] === "{") {
        text += until("}")
      } else {
        const lead = src.slice(p, p + 4).join("")
        text += lead
        p += 4
        const next = src.slice(p, p + 6).join("")
        if (/^d[89ab]/i.test(lead) && /^\\ud[c-f][0-9a-f]{2}$/i.test(next)) {
          text += next
          p += 6
        }
      }
    }
    return atom(text)
  }

  const isWord = (text: Text, i: number) =>
    i >= 0 && i < text.cps.length && WORD.test(text.cps[i] as string)

  function compileProgram(node: Node, back: boolean): number {
    const states: State[] = []
    const add = (state: State): number => {
      if (++size > MAX_STATES) {
        throw new UnsupportedPatternError(
          `it expands to more than ${MAX_STATES.toLocaleString("en-US")} states`,
        )
      }
      return states.push(state) - 1
    }
    // Emit `node` continuing to `next`; return its entry state index.
    const emit = (n: Node, next: number): number => {
      if (++work > MAX_WORK) {
        throw new UnsupportedPatternError("it expands to too many steps")
      }
      switch (n.k) {
        case "atom":
          return add({ re: n.re, to: [next] })
        case "seq":
          return (back ? n.of : [...n.of].reverse()).reduce((to, x) => emit(x, to), next)
        case "alt":
          return add({ to: n.of.map((x) => emit(x, next)) })
        case "rep": {
          let to = next
          if (n.max === Number.POSITIVE_INFINITY) {
            to = add({ to: [next] })
            ;(states[to] as State).to.push(emit(n.of, to))
          } else {
            for (let i = n.min; i < n.max; i++) {
              to = add({ to: [next, emit(n.of, to)] })
            }
          }
          for (let i = 0; i < n.min; i++) {
            const at = emit(n.of, to)
            if (at === to) break
            to = at
          }
          return to
        }
        case "at": {
          const is = n.is
          return add({
            to: [next],
            at: (i, text) =>
              is === "^"
                ? i === 0
                : is === "$"
                  ? i === text.cps.length
                  : (isWord(text, i - 1) !== isWord(text, i)) === (is === "b"),
          })
        }
        case "look": {
          let id = compiledLooks.get(n)
          if (id === undefined) {
            if (++lookarounds > MAX_LOOKAROUNDS) {
              throw new UnsupportedPatternError(
                `more than ${MAX_LOOKAROUNDS} lookarounds aren't supported`,
              )
            }
            id = compileProgram(n.of, !n.behind)
            compiledLooks.set(n, id)
          }
          const not = n.not
          return add({
            to: [next],
            at: (i, text) => ((text.marks[id] as Uint8Array)[i] === 1) !== not,
          })
        }
      }
    }
    const end = add({ to: [] })
    const start = emit(node, end)
    return programs.push({ states, start, end, back }) - 1
  }

  compileProgram(alternatives(), false)

  return {
    states: size,
    work,
    test(input: string): boolean {
      const text: Text = { cps: [...input], marks: [] }
      // Inner lookaround passes come first; each marks every position where it holds.
      const last = programs.length - 1
      for (let idx = 0; idx <= last; idx++) {
        text.marks.push(run(programs[idx] as Program, text, idx === last))
      }
      return (text.marks[last] as Uint8Array).includes(1)
    },
  }
}

function run({ states, start, end, back }: Program, text: Text, stopAtFirst: boolean): Uint8Array {
  const n = text.cps.length
  const marks = new Uint8Array(n + 1)
  const seen = new Int32Array(states.length).fill(-1)
  const stack: number[] = []
  for (let step = 0; step <= n; step++) {
    const i = back ? n - step : step
    stack.push(start)
    const reading: number[] = []
    while (stack.length > 0) {
      const s = stack.pop() as number
      if (seen[s] === step) continue
      seen[s] = step
      const st = states[s] as State
      if (s === end) {
        marks[i] = 1
        if (stopAtFirst) return marks
      } else if (st.re) {
        reading.push(s)
      } else if (!st.at || st.at(i, text)) {
        for (const to of st.to) stack.push(to)
      }
    }
    if (step === n) break
    const c = text.cps[back ? i - 1 : i] as string
    const hit = new Map<RegExp, boolean>()
    for (const s of reading) {
      const st = states[s] as State
      const re = st.re as RegExp
      let ok = hit.get(re)
      if (ok === undefined) {
        ok = re.test(c)
        hit.set(re, ok)
      }
      if (ok) stack.push(st.to[0] as number)
    }
  }
  return marks
}
