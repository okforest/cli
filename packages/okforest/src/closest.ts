import { editDistance } from "@okforest/okf"

/** The candidate nearest to a mistyped word, if any is close: two edits away
 * at most, or one when either is short, where two would make it another word
 * (`lint` isn't `init`, nor `--rename` `--name`). */
export function closest(word: string, candidates: readonly string[]): string | undefined {
  let best: { candidate: string; distance: number } | undefined
  for (const candidate of candidates) {
    const most = Math.min(letters(word), letters(candidate)) > 5 ? 2 : 1
    const distance = editDistance(word, candidate, most)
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
