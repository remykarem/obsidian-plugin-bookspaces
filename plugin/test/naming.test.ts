import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";

// The plugin was renamed away from its working name. Guard against it creeping back in
// (the word is built from parts so this file does not match itself).
const OLD = new RegExp(["sylla", "bus"].join(""), "i");
const root = resolve(__dirname, "..");

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}

describe("naming", () => {
  it("no trace of the old plugin name in source, tests, styles or manifests", () => {
    const files = [
      ...walk(join(root, "src")),
      ...walk(join(root, "test")),
      join(root, "styles.css"),
      join(root, "manifest.json"),
      join(root, "package.json"),
    ].filter((f) => f !== __filename);
    const hits: string[] = [];
    for (const f of files) {
      if (OLD.test(f)) hits.push(`${f} (file name)`);
      readFileSync(f, "utf8").split("\n").forEach((l, i) => OLD.test(l) && hits.push(`${f}:${i + 1}: ${l.trim()}`));
    }
    expect(hits).toEqual([]);
  });
});
