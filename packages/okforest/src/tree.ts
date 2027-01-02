import { stat } from "node:fs/promises"
import { resolve } from "node:path"
import type { Tree, TreeOutline } from "@okforest/okf"
import { readOutline, readTree } from "@okforest/okf/node"
import { type Io, UsageError } from "./io.js"

/** Read the tree at a user-supplied path, or explain why not. */
export function loadTree(path: string, io: Io): Promise<Tree> {
  return load(path, io, readTree)
}

/** As {@link loadTree}, without reading the tree's pages. */
export function loadOutline(path: string, io: Io): Promise<TreeOutline> {
  return load(path, io, readOutline)
}

async function load<T>(path: string, io: Io, read: (dir: string) => Promise<T>): Promise<T> {
  const dir = resolve(io.cwd, path)
  const info = await stat(dir).catch(() => undefined)
  if (!info) throw new UsageError(`No such directory: ${path}`)
  if (!info.isDirectory())
    throw new UsageError(`Not a directory: ${path} (give the tree's root folder).`)
  try {
    return await read(dir)
  } catch (error) {
    throw new UsageError(`Could not read ${path}: ${(error as Error).message}`)
  }
}
