import { Writable } from "node:stream"
import { allowEarlyClose } from "../src/pipe.js"

/** A stream whose writes fail, as standard output's do. */
const failing = (code: string) =>
  new Writable({
    write: (_chunk, _encoding, done) => done(Object.assign(new Error(code), { code })),
  })

/** What's reported as a failure when writing to a stream fails with a code. */
async function reported(code: string) {
  const failures: string[] = []
  const stream = failing(code)
  allowEarlyClose(stream, (error) => failures.push(error.message))
  const closed = new Promise((resolve) => stream.once("close", resolve))
  stream.write("x")
  await closed
  return failures
}

describe("allowEarlyClose", () => {
  it("lets a reader stop early", async () => {
    expect(await reported("EPIPE")).toEqual([])
    expect(await reported("EOF")).toEqual([])
  })

  it("reports any other failure to write", async () => {
    expect(await reported("ENOSPC")).toEqual(["ENOSPC"])
  })
})
