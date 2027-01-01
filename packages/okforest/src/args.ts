import { type ParseArgsConfig, parseArgs } from "node:util"
import { closest, didYouMean } from "./closest.js"
import { UsageError } from "./io.js"

type Options = NonNullable<ParseArgsConfig["options"]>

/** Parse a command's options (and `--help`) and positionals, suggesting the
 * option meant for one it doesn't have. */
export function parseOptions<const T extends Options>(args: readonly string[], options: T) {
  const all = { ...options, help: { type: "boolean", short: "h" } } as const
  try {
    return parseArgs({ args: [...args], options: all, allowPositionals: true, strict: true })
  } catch (error) {
    if ((error as { code?: unknown }).code !== "ERR_PARSE_ARGS_UNKNOWN_OPTION") throw error
    // Node names the option only in its message: "Unknown option '--fromat'. ..."
    const option = /'(-[^']*)'/.exec((error as Error).message)?.[1] ?? ""
    const near = closest(
      option,
      Object.keys(all).map((name) => `--${name}`),
    )
    throw new UsageError(
      `Unknown option \`${option}\`.${didYouMean(near)} Run the command with \`--help\` for its options.`,
    )
  }
}

/** Parse a command's arguments: options plus at most one positional path. */
export function parseCommand<const T extends Options>(args: readonly string[], options: T) {
  const { values, positionals } = parseOptions(args, options)
  if (positionals.length > 1) {
    throw new UsageError(`Expected one path, got ${positionals.length}: ${positionals.join(" ")}`)
  }
  return { values, path: positionals[0] ?? "." }
}

export function formatOption(value: unknown): "text" | "json" {
  if (value === undefined || value === "text") return "text"
  if (value === "json") return "json"
  throw new UsageError(`--format must be \`text\` or \`json\` (got \`${String(value)}\`).`)
}
