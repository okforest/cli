#!/usr/bin/env node
// Keep okforest/template-blank-knowledge as the released `okforest init`
// writes it: it's never edited by hand.
//
//   pnpm template:blank          # check it: exits 1, with the diff, if it's behind
//   pnpm template:blank <path>   # update a clean checkout of it, to commit there
//
// It lives here rather than in the template, since everyone who uses the
// template gets a copy of every file in it. .github/workflows/blank-template.yaml
// runs the check weekly.

import { spawnSync } from "node:child_process"
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"

const REPO = "https://github.com/okforest/template-blank-knowledge"
const NAME = "My knowledge"
/** Init dates this file the day it runs, which alone isn't a change. */
const LOG = "okf/log.md"
const DATE = /^## \d{4}-\d{2}-\d{2}$/m

function run(command, args, cwd) {
  const { status, stdout, stderr, error } = spawnSync(command, args, { cwd, encoding: "utf8" })
  if (status !== 0) throw new Error(`${command} ${args.join(" ")} failed: ${error ?? stderr}`)
  return stdout
}

const work = realpathSync(mkdtempSync(join(tmpdir(), "blank-template-")))
try {
  const given = process.argv[2]
  const template = given ? realpathSync(given) : join(work, "template")
  if (!given) run("git", ["clone", "--quiet", "--depth", "1", REPO, template], work)
  if (resolve(run("git", ["rev-parse", "--show-toplevel"], template).trim()) !== template) {
    throw new Error(`${given} is not the root of a repository`)
  }
  if (!run("git", ["remote", "get-url", "origin"], template).includes("template-blank-knowledge")) {
    throw new Error(`${given} is not a checkout of ${REPO}`)
  }
  if (run("git", ["status", "--porcelain"], template)) {
    throw new Error(`${given} has changes that aren't committed`)
  }

  // Run from outside this workspace, so npx fetches the released CLI.
  const fresh = join(work, "fresh")
  mkdirSync(fresh)
  const cli = ["--yes", "okforest@latest"]
  const version = run("npx", [...cli, "--version"], work).trim()
  run("npx", [...cli, "init", "fresh", "--name", NAME], work)

  const date = readFileSync(join(template, LOG), "utf8").match(DATE)?.[0]
  if (date) {
    const log = join(fresh, LOG)
    writeFileSync(log, readFileSync(log, "utf8").replace(DATE, date))
  }

  // Every file is init's, so one it no longer writes goes too.
  for (const file of run("git", ["ls-files", "-z"], template).split("\0").filter(Boolean)) {
    rmSync(join(template, file))
  }
  cpSync(fresh, template, { recursive: true })
  run("git", ["add", "--all"], template)
  const diff = run("git", ["diff", "--cached"], template)

  if (!diff) {
    console.log(`The Blank template is what okforest ${version} init writes.`)
  } else if (given) {
    console.log(run("git", ["diff", "--cached", "--stat"], template))
    console.log(`Updated to okforest ${version} init. Review it, then commit it there.`)
  } else {
    console.log(diff)
    console.error(
      `The Blank template isn't what okforest ${version} init writes (above: what would change).\n` +
        "If init is right, run `pnpm template:blank <path to a checkout of it>` and open a pull\n" +
        "request there. If the template is (Dependabot updated an action), update init first.",
    )
    process.exitCode = 1
  }
} finally {
  rmSync(work, { recursive: true, force: true })
}
