#!/usr/bin/env node
import { EXIT } from "./io.js"
import { main } from "./main.js"
import { allowEarlyClose } from "./pipe.js"

const env = process.env
const color =
  env.FORCE_COLOR !== undefined
    ? env.FORCE_COLOR !== "0"
    : Boolean(process.stdout.isTTY) && env.NO_COLOR === undefined && env.TERM !== "dumb"

let writeFailed = false
for (const stream of [process.stdout, process.stderr]) {
  allowEarlyClose(stream, (error) => {
    // Without standard error, the exit code is all that's left to say so.
    if (!writeFailed && stream !== process.stderr) console.error(error)
    writeFailed = true
    process.exitCode = EXIT.usage
  })
}

const code = await main(process.argv.slice(2), {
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
// What failed to write may have been the findings: 2, whatever they were.
if (!writeFailed) process.exitCode = code
