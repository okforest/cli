import { defineConfig } from "tsdown"

export default defineConfig({
  entry: ["src/index.ts", "src/frontmatter.ts"],
  format: ["esm"],
  target: "node22",
  dts: true,
  clean: true,
})
