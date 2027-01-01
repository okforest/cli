import { closest, didYouMean } from "./closest.js"
import { initCommand } from "./commands/init.js"
import { inventoryCommand } from "./commands/inventory.js"
import { newCommand } from "./commands/new.js"
import { ruleCommand } from "./commands/rule.js"
import { typesCommand } from "./commands/types.js"
import { validateCommand } from "./commands/validate.js"
import { EXIT, type Io, UsageError, VERSION } from "./io.js"

export const HELP = `okforest ${VERSION}: validate, inventory, and scaffold Open Knowledge Format (OKF) trees

Usage
  okforest validate [path] [--format text|json]
  okforest inventory [path] [--format text|json]
  okforest init [path] [--name <name>]
  okforest new <type> <file> [--title <title>] [--description <text>]
               [--root <path>]
  okforest rule [rule] [--format text|json]
  okforest types init [path] [--type <type>]... [--dry-run]

Commands
  validate    Check a tree against OKF, by the version it declares, and
              OKForest conventions.
  inventory   List every type, tag, and frontmatter key in use, with counts
              and likely near-duplicates.
  init        Create an empty tree. For a company tree, start from
              https://github.com/okforest/template-company-knowledge.
  new         Create a concept of a type, from the type's template
              (.okforest/types/<type>.template.md) when it has one. Run it from
              the tree's root folder, or name that with --root.
  rule        Explain a rule: why it exists, an example, and the fix.
              Without a rule, list every rule.
  types       Work with the tree's type schemas (.okforest/types/):
              \`types init\` drafts one for each type in use that has none.

Options
  -h, --help      Show help (also: okforest <command> --help)
  -v, --version   Show the version

Exit codes
  0   Success. For validate: no errors (warnings and info never fail).
  1   validate found errors.
  2   The command couldn't run: a mistyped command or option, say, or a path
      that doesn't exist. The reason is on stderr.

Diagram syntax checks need the optional packages \`@d2lang/d2\` and \`mermaid\`
installed alongside okforest, e.g.:
  npx -p okforest -p @d2lang/d2 -p mermaid okforest validate .

Docs and source: https://github.com/okforest/cli
`

const COMMANDS = {
  validate: validateCommand,
  inventory: inventoryCommand,
  init: initCommand,
  new: newCommand,
  rule: ruleCommand,
  types: typesCommand,
} as const

/** Run the CLI and return its exit code. */
export async function main(argv: readonly string[], io: Io): Promise<number> {
  const [command, ...rest] = argv
  try {
    if (command === undefined || command === "-h" || command === "--help" || command === "help") {
      io.stdout(HELP)
      return command === undefined ? EXIT.usage : EXIT.ok
    }
    if (command === "-v" || command === "--version") {
      io.stdout(`${VERSION}\n`)
      return EXIT.ok
    }
    if (!Object.hasOwn(COMMANDS, command)) {
      const near = closest(command, Object.keys(COMMANDS))
      throw new UsageError(
        `Unknown command \`${command}\`.${didYouMean(near)} Run \`okforest --help\` for usage.`,
      )
    }
    return await COMMANDS[command as keyof typeof COMMANDS](rest, io)
  } catch (error) {
    if (error instanceof UsageError || isArgsError(error)) {
      io.stderr(`okforest: ${(error as Error).message}\n`)
      return EXIT.usage
    }
    throw error
  }
}

function isArgsError(error: unknown): boolean {
  const code = (error as { code?: unknown })?.code
  return typeof code === "string" && code.startsWith("ERR_PARSE_ARGS_")
}
