import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

/** Runs the entry point itself, in this process: what it does with `main`. */
describe("the okforest command", () => {
  const { argv, exitCode } = process
  const streams = [process.stdout, process.stderr]
  let work: string
  let listeners: ReturnType<typeof process.stdout.listeners>[]
  beforeEach(async () => {
    work = await mkdtemp(join(tmpdir(), "okforest-cli-"))
    vi.resetModules()
    listeners = streams.map((stream) => stream.listeners("error"))
  })
  afterEach(async () => {
    process.argv = argv
    process.exitCode = exitCode
    vi.restoreAllMocks()
    // Importing the entry point listens for errors on both streams.
    streams.forEach((stream, i) => {
      for (const listener of stream.listeners("error")) {
        if (!listeners[i]?.includes(listener)) stream.off("error", listener as () => void)
      }
    })
    await rm(work, { recursive: true, force: true })
  })

  it("exits 2, not validate's 1, on an unforeseen failure, and says what it was", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {})
    // A page can't be made inside a file.
    await writeFile(join(work, "file"), "")
    process.argv = ["node", "okforest", "new", "Note", "file/a.md", "--root", work]
    await import("../src/cli.js")
    expect(process.exitCode).toBe(2)
    expect(error).toHaveBeenCalledWith(expect.any(Error))
  })

  it("lets a reader of its output stop early", async () => {
    vi.spyOn(process.stdout, "write").mockReturnValue(true)
    process.argv = ["node", "okforest", "--version"]
    await import("../src/cli.js")
    const closed = Object.assign(new Error("write EPIPE"), { code: "EPIPE" })
    expect(process.stdout.emit("error", closed)).toBe(true)
    expect(process.exitCode).toBe(0)
  })

  it("exits 2 when its output can't be written, saying why once", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {})
    const full = Object.assign(new Error("write ENOSPC"), { code: "ENOSPC" })
    // As a file does: the error comes during the write, before main returns.
    vi.spyOn(process.stdout, "write").mockImplementation(() => process.stdout.emit("error", full))
    process.argv = ["node", "okforest", "--version"]
    await import("../src/cli.js")
    expect(process.exitCode).toBe(2)
    process.stdout.emit("error", full)
    expect(error.mock.calls).toEqual([[full]])
  })
})
