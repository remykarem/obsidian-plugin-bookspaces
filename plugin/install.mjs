// Copies the built plugin into a vault: node install.mjs /path/to/vault
import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { join, resolve } from "node:path";

const vault = process.argv[2];
if (!vault) {
  console.error("usage: node install.mjs /path/to/vault");
  process.exit(1);
}
const dest = join(resolve(vault), ".obsidian", "plugins", "syllabus");
for (const f of ["main.js", "manifest.json", "styles.css"]) {
  if (!existsSync(f)) {
    console.error(`missing ${f}; run "npm run build" first`);
    process.exit(1);
  }
}
mkdirSync(dest, { recursive: true });
for (const f of ["main.js", "manifest.json", "styles.css"]) copyFileSync(f, join(dest, f));
console.log(`installed to ${dest}`);
