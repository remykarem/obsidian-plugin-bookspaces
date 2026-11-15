import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Panel tests (test/panel/*) run on a fake `obsidian` module; panel files opt into a DOM with
// `// @vitest-environment happy-dom`. The real package ships only types, so the alias is always safe.
export default defineConfig({
  resolve: {
    alias: { obsidian: fileURLToPath(new URL("./test/helpers/obsidian.ts", import.meta.url)) },
  },
});
