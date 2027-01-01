#!/usr/bin/env node
import { EXIT } from "./io.js"
import { main } from "./main.js"

const env = process.env
const color =
  env.FORCE_COLOR !== undefined
    ? env.FORCE_COLOR !== "0"
    : Boolean(process.stdout.isTTY) && env.NO_COLOR === undefined && env.TERM !== "dumb"

process.exitCode = await main(process.argv.slice(2), {
  stdout: (text) => process.stdout.write(text),
  stderr: (text) => process.stderr.write(text),
  color,
  cwd: process.cwd(),
}).catch((error: unknown) => {
  // Anything unforeseen, such as a folder it can't write to: Node would exit
  // 1, which says that validate found errors.
  console.error(error)
  return EXIT.usage
})
