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

  // The user-facing words are "stub" and "page", never "entry"/"entries". Internals (identifiers,
  // `"entry"` discriminants, CSS classes, comments) keep the word; only these user-visible spots are scanned.
  // Allow-list: comments (lines starting with //, * or /*) the bare discriminant strings "entry", and `${...}` interpolations (identifiers).
  const WORD = /\b[Ee]ntr(y|ies)\b/;
  const FILES = [
    ...walk(join(root, "src", "panel", "menus")),
    join(root, "src", "core", "options.ts"),
    join(root, "src", "panel", "entryOpen.ts"),
    join(root, "src", "panel", "viewHosts.ts"),
    join(root, "src", "panel", "selection.ts"),
    join(root, "src", "panel", "entryToolbarState.ts"),
    ...walk(join(root, "src", "bookCreation")),
    ...walk(join(root, "src", "flashcards")),
    // quotesPanel.ts is left out: it names the shared row class "bookspaces-entry" (a CSS class, not shown text).
    ...walk(join(root, "src", "quotes")).filter((f) => !f.endsWith("quotesPanel.ts")),
    // conceptsPanel.ts is left out for the same reason (the shared row class "bookspaces-entry").
    ...walk(join(root, "src", "concepts")).filter((f) => !f.endsWith("conceptsPanel.ts")),
    join(root, "src", "glossary", "glossaryConcepts.ts"),
    join(root, "src", "core", "concepts.ts"),
    join(root, "src", "core", "importBookspaces.ts"),
    join(root, "src", "glossary", "importedTerms.ts"),
    join(root, "src", "glossary", "importMentions.ts"),
    join(root, "src", "settings", "settingsTab.ts"),
    ...walk(join(root, "src", "related")),
  ];
  it("no 'entry'/'entries' in user-visible strings (menus, options, book creation)", () => {
    const hits: string[] = [];
    for (const f of FILES) {
      readFileSync(f, "utf8").split("\n").forEach((l, i) => {
        if (/^\s*(\/\/|\*|\/\*)/.test(l)) return;
        const code = l.replace(/\/\/.*$/, "").replace(/"entry"/g, "");
        const strings = code.match(/"(?:[^"\\]|\\.)*"|`(?:[^`\\]|\\.)*`/g) ?? [];
        if (strings.some((s) => WORD.test(s.replace(/\$\{[^}]*\}/g, "")))) hits.push(`${f}:${i + 1}: ${l.trim()}`);
      });
    }
    expect(hits).toEqual([]);
  });

  it("README.md never says 'entry'/'entries' except in identifiers or code", () => {
    const text = readFileSync(join(root, "README.md"), "utf8").replace(/`[^`]*`/g, "");
    expect(text.split("\n").filter((l) => WORD.test(l))).toEqual([]);
  });
});
