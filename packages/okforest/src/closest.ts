/** The candidate nearest to a mistyped word, if any is close: two edits away
 * at most, or one when either is short, where two would make it another word
 * (`lint` isn't `init`, nor `--rename` `--name`). */
export function closest(word: string, candidates: readonly string[]): string | undefined {
  let best: { candidate: string; distance: number } | undefined
  for (const candidate of candidates) {
    const most = Math.min(letters(word), letters(candidate)) > 5 ? 2 : 1
    const distance = edits(word, candidate)
    if (distance <= most && (!best || distance < best.distance)) best = { candidate, distance }
  }
  return best?.candidate
}

/** A word's length, without an option's dashes. */
const letters = (word: string) => word.replace(/^-+/, "").length

/** " Did you mean `x`?", or nothing without a candidate near enough. */
export function didYouMean(near: string | undefined): string {
  return near === undefined ? "" : ` Did you mean \`${near}\`?`
}

/** The edits between two words: letters added, removed, or changed, or two
 * neighbors swapped. */
function edits(a: string, b: string): number {
  let beforePrevious: number[] = []
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const current = [i]
    for (let j = 1; j <= b.length; j++) {
      const swapped = i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]
      current[j] = Math.min(
        (previous[j] as number) + 1,
        (current[j - 1] as number) + 1,
        (previous[j - 1] as number) + (a[i - 1] === b[j - 1] ? 0 : 1),
        swapped ? (beforePrevious[j - 2] as number) + 1 : Number.POSITIVE_INFINITY,
      )
    }
    beforePrevious = previous
    previous = current
  }
  return previous[b.length] as number
}
