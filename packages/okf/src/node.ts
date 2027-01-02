import { readdir, readFile } from "node:fs/promises"
import { join } from "node:path"
import {
  declaredOkfVersion,
  ignoreMatcher,
  isTypeFilePath,
  outlineTree,
  parseTree,
  readSettings,
  SETTINGS_PATH,
} from "./tree.js"
import type { Tree, TreeFile, TreeOutline } from "./types.js"

/**
 * Read a tree from disk and build its model with {@link parseTree}. Reads the
 * text of `.okforest/settings.yaml`, of its type schemas and templates, and of markdown
 * files its `ignore:` globs don't leave out; other files are listed by path
 * only, so links to them can be checked. `.git/` is not walked, and symbolic links are not followed.
 */
export async function readTree(root: string): Promise<Tree> {
  return parseTree(await readTreeFiles(root))
}

/**
 * Read a tree's outline from disk with {@link outlineTree}: its files, settings,
 * type schemas, and templates, without reading or parsing its pages.
 */
export async function readOutline(root: string): Promise<TreeOutline> {
  const paths = await listFiles(root)
  const wanted = paths.filter(
    (path) => path === SETTINGS_PATH || path === "index.md" || isTypeFilePath(path),
  )
  const texts = await readTexts(root, wanted)
  const typeTexts = new Map([...texts].filter(([path]) => isTypeFilePath(path)))
  return outlineTree(paths, texts.get(SETTINGS_PATH), typeTexts, {
    okfVersion: declaredOkfVersion(texts.get("index.md")),
  })
}

/** The files {@link readTree} would hand to `parseTree`. */
export async function readTreeFiles(root: string): Promise<TreeFile[]> {
  const paths = await listFiles(root)
  const settings = await readTexts(root, paths.includes(SETTINGS_PATH) ? [SETTINGS_PATH] : [])
  const isIgnored = ignoreMatcher(readSettings(settings.get(SETTINGS_PATH))?.ignore ?? [])
  const wanted = paths.filter(
    (path) => isTypeFilePath(path) || (path.endsWith(".md") && !isIgnored(path)),
  )
  const texts = new Map([...settings, ...(await readTexts(root, wanted))])
  return paths.map((path) => {
    const text = texts.get(path)
    return text === undefined ? { path } : { path, text }
  })
}

/** Every file's path under `root`, a folder at a time in name order, without `.git/`. */
async function listFiles(root: string): Promise<string[]> {
  const paths: string[] = []
  const walk = async (dir: string, prefix: string): Promise<void> => {
    const entries = await readdir(dir, { withFileTypes: true })
    entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
    for (const entry of entries) {
      const path = prefix ? `${prefix}/${entry.name}` : entry.name
      if (entry.isDirectory()) {
        if (entry.name !== ".git") await walk(join(dir, entry.name), path)
      } else if (entry.isFile()) {
        paths.push(path)
      }
    }
  }
  await walk(root, "")
  return paths
}

/** How many files are read at once: few enough never to run out of handles. */
const AT_ONCE = 32

async function readTexts(root: string, paths: readonly string[]): Promise<Map<string, string>> {
  const texts = new Map<string, string>()
  for (let i = 0; i < paths.length; i += AT_ONCE) {
    const batch = paths.slice(i, i + AT_ONCE)
    const read = await Promise.all(batch.map((path) => readFile(join(root, path), "utf8")))
    batch.forEach((path, j) => {
      texts.set(path, read[j] as string)
    })
  }
  return texts
}
