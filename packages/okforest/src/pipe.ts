import type { Writable } from "node:stream"

/** Let a reader stop early (`okforest validate . | head -1`): what it doesn't
 * read is dropped, and the command finishes, with the exit code it would have
 * had. Any other failure to write, such as a full disk, goes to `failed`. */
export function allowEarlyClose(stream: Writable, failed: (error: Error) => void): void {
  stream.on("error", (error: NodeJS.ErrnoException) => {
    // Windows says EOF where others say EPIPE.
    if (error.code !== "EPIPE" && error.code !== "EOF") failed(error)
  })
}
