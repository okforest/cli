import { defineConfig } from "tsdown"

export default defineConfig({
  entry: ["src/index.ts", "src/frontmatter.ts"],
  format: ["esm"],
  target: "node22",
  dts: {
    resolve: ["@cfworker/json-schema"],
  },
  deps: {
    alwaysBundle: ["@cfworker/json-schema"],
    onlyBundle: ["@cfworker/json-schema"],
  },
  clean: true,
})
