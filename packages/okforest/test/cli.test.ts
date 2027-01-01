import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

/** Runs the entry point itself, in this process: what it does with `main`. */
describe("the okforest command", () => {
  const { argv, exitCode } = process
  let work: string
  beforeEach(async () => {
    work = await mkdtemp(join(tmpdir(), "okforest-cli-"))
    vi.resetModules()
  })
  afterEach(async () => {
    process.argv = argv
    process.exitCode = exitCode
    vi.restoreAllMocks()
    await rm(work, { recursive: true, force: true })
  })

  it("exits 2, not validate's 1, on an unforeseen failure, and says what it was", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {})
    // A repository can't be made inside a file.
    await writeFile(join(work, "file"), "")
    process.argv = ["node", "okforest", "init", join(work, "file", "repo")]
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
})
