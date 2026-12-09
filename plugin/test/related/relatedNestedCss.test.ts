import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

it("hides the Related host in an editor nested in another (a table cell)", () => {
  expect(readFileSync("styles.css", "utf8")).toMatch(/\.cm-editor \.cm-editor \.bookspaces-related-host\s*\{\s*display:\s*none/);
});
