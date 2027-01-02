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
 * type schemas, and templates. The only page it reads is the root `index.md`,
 * for its `okf_version`.
 */
export async function readOutline(root: string): Promise<TreeOutline> {
  const { paths, texts } = await readSome(root, (path) => path === "index.md")
  const typeTexts = new Map([...texts].filter(([path]) => isTypeFilePath(path)))
  return outlineTree(paths, texts.get(SETTINGS_PATH), typeTexts, {
    okfVersion: declaredOkfVersion(texts.get("index.md")),
  })
}

/** The files {@link readTree} would hand to `parseTree`. */
export async function readTreeFiles(root: string): Promise<TreeFile[]> {
  const { paths, texts } = await readSome(root, () => true)
  return paths.map((path) => {
    const text = texts.get(path)
    return text === undefined ? { path } : { path, text }
  })
}

/** Every file's path, and the texts of the settings, the type files, and the
 * markdown files that `wanted` picks and the settings don't ignore. */
async function readSome(
  root: string,
  wanted: (path: string) => boolean,
): Promise<{ paths: string[]; texts: Map<string, string> }> {
  const paths = await listFiles(root)
  const texts = new Map<string, string>()
  if (paths.includes(SETTINGS_PATH)) await readInto(texts, root, [SETTINGS_PATH])
  const isIgnored = ignoreMatcher(readSettings(texts.get(SETTINGS_PATH))?.ignore ?? [])
  await readInto(
    texts,
    root,
    paths.filter(
      (path) => isTypeFilePath(path) || (path.endsWith(".md") && wanted(path) && !isIgnored(path)),
    ),
  )
  return { paths, texts }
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

async function readInto(
  texts: Map<string, string>,
  root: string,
  paths: readonly string[],
): Promise<void> {
  for (let i = 0; i < paths.length; i += AT_ONCE) {
    const batch = paths.slice(i, i + AT_ONCE)
    const read = await Promise.all(batch.map((path) => readFile(join(root, path), "utf8")))
    batch.forEach((path, j) => {
      texts.set(path, read[j] as string)
    })
  }
}
