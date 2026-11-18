// Copies the built plugin into a vault: node install.mjs /path/to/vault
import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { join, resolve } from "node:path";

const vault = process.argv[2];
if (!vault) {
  console.error("usage: node install.mjs /path/to/vault");
  process.exit(1);
}
const plugins = join(resolve(vault), ".obsidian", "plugins");
const dest = join(plugins, "bookspaces");
for (const f of ["main.js", "manifest.json", "styles.css"]) {
  if (!existsSync(f)) {
    console.error(`missing ${f}; run "npm run build" first`);
    process.exit(1);
  }
}
mkdirSync(dest, { recursive: true });
for (const f of ["main.js", "manifest.json", "styles.css"]) copyFileSync(f, join(dest, f));
console.log(`installed to ${dest}`);

// The plugin used to be called "Syllabus" (folder "syllabus"). Carry its settings over once; never delete anything.
const oldDir = join(plugins, ["sylla", "bus"].join(""));
const oldData = join(oldDir, "data.json");
const newData = join(dest, "data.json");
if (existsSync(oldData) && !existsSync(newData)) {
  copyFileSync(oldData, newData);
  console.log(`copied settings from ${oldData}`);
}
if (existsSync(oldDir)) {
  console.log(`note: the old plugin folder ${oldDir} is still there; disable or remove it (it is not touched).`);
}
