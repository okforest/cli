import { readFileSync } from "node:fs"
import { join } from "node:path"
import { HELP, main } from "../src/main.js"
import { run } from "./helpers.js"

const version = (
  JSON.parse(readFileSync(join(import.meta.dirname, "..", "package.json"), "utf8")) as {
    version: string
  }
).version

describe("okforest", () => {
  it("prints help and exits 2 with no command", async () => {
    expect(await run([])).toEqual({ code: 2, stdout: HELP, stderr: "" })
  })

  it.each([["--help"], ["-h"], ["help"]])("prints help for %s", async (flag) => {
    expect(await run([flag])).toEqual({ code: 0, stdout: HELP, stderr: "" })
  })

  it.each([["--version"], ["-v"]])("prints the package version for %s", async (flag) => {
    expect(await run([flag])).toEqual({ code: 0, stdout: `${version}\n`, stderr: "" })
  })

  it("rejects unknown commands and options with exit 2", async () => {
    expect(await run(["frob"])).toMatchObject({
      code: 2,
      stderr: expect.stringMatching(/Unknown command `frob`/),
    })
    expect(await run(["toString"])).toMatchObject({ code: 2 })
    expect(await run(["validate", "--bogus"])).toMatchObject({
      code: 2,
      stderr:
        "okforest: Unknown option `--bogus`. Run the command with `--help` for its options.\n",
    })
    expect(await run(["validate", "a", "b"])).toMatchObject({
      code: 2,
      stderr: "okforest: Expected one path, got 2: a b\n",
    })
  })

  it.each([
    [["validat", "."], "command `validat`. Did you mean `validate`?"],
    [["inti"], "command `inti`. Did you mean `init`?"],
    [["types", "innit"], "command `types innit`. Did you mean `types init`?"],
    [["validate", "--fromat", "json"], "option `--fromat`. Did you mean `--format`?"],
    [["rule", "--formt=json"], "option `--formt`. Did you mean `--format`?"],
    [["types", "init", "--dryrun"], "option `--dryrun`. Did you mean `--dry-run`?"],
    [["new", "Note", "a.md", "--titel", "A"], "option `--titel`. Did you mean `--title`?"],
  ])("suggests what was meant by %j", async (args, message) => {
    const { code, stdout, stderr } = await run(args)
    expect({ code, stdout }).toEqual({ code: 2, stdout: "" })
    expect(stderr).toContain(`okforest: Unknown ${message} Run `)
  })

  it("suggests nothing for a word that isn't close", async () => {
    for (const args of [
      ["lint"],
      ["run"],
      ["invite"],
      ["validate", "--json"],
      ["init", "--rename"],
    ]) {
      expect((await run(args)).stderr).not.toContain("Did you mean")
    }
  })

  it.each([
    [["validate", "-hx"], "-x"],
    [["types", "init", "--no-dry-run"], "--no-dry-run"],
    [["validate", "--format'x"], "--format'x"],
  ])("names the unknown option in %j", async (args, option) => {
    expect((await run(args)).stderr).toContain(`okforest: Unknown option \`${option}\`.`)
  })

  it("exits 2 for an option without its value, as Node says it", async () => {
    expect(await run(["validate", "--format"])).toMatchObject({
      code: 2,
      stdout: "",
      stderr: expect.stringMatching(/^okforest: Option '--format <value>' argument missing/),
    })
  })

  it("lists its exit codes, and validate's", async () => {
    for (const args of [["--help"], ["validate", "--help"]]) {
      expect((await run(args)).stdout).toMatch(/^Exit codes\n {2}0 .*\n {2}1 .*\n {2}2 /m)
    }
  })

  it.each([["validate"], ["inventory"], ["init"]])(
    "prints help for `%s --help`",
    async (command) => {
      const result = await run([command, "--help"])
      expect(result.code).toBe(0)
      expect(result.stdout).toMatch(new RegExp(`^Usage: okforest ${command} `))
    },
  )

  it("rethrows unexpected errors, such as a broken output stream", async () => {
    const failing = () => {
      throw new Error("EPIPE")
    }
    await expect(
      main(["--version"], { stdout: failing, stderr: failing, color: false, cwd: "." }),
    ).rejects.toThrow("EPIPE")
  })
})
