/** Text for an `index.md` entry or heading, which is one line. */
export const oneLine = (text: string): string => text.replace(/\s+/g, " ").trim()

/** An `index.md` entry: a link labeled with plain text, to a path as it is on
 * disk, with what would end either early, or read as something else, escaped. */
export function indexEntry(label: string, path: string, description = ""): string {
  const text = label.replace(/[\\[\]<`]|&(?=#?\w+;)/g, "\\$&")
  const encode = (char: string) =>
    char === "(" ? "%28" : char === ")" ? "%29" : encodeURIComponent(char)
  const target = path.replace(/[\s\p{Cc}%#?:&()<>]/gu, encode)
  return `* [${text}](${target})${description ? ` - ${description}` : ""}`
}
