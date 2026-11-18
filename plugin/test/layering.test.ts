import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync, existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

const src = resolve(__dirname, "../src");

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (p.endsWith(".ts")) out.push(p);
  }
  return out;
}

/** Every module specifier in a file: from "x", import "x", import("x"), require("x"), export ... from "x". */
function specs(text: string): string[] {
  const out: string[] = [];
  const re = /(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\s*\(\s*)["']([^"']+)["']/g;
  for (const m of text.matchAll(re)) out.push(m[1]);
  return out;
}

function resolveSpec(file: string, spec: string): string | null {
  const base = resolve(dirname(file), spec);
  for (const c of [base + ".ts", join(base, "index.ts")]) if (existsSync(c)) return c;
  return null;
}

/** Top-level folder under src/ a relative specifier lands in ("" for src/ itself, e.g. ../main). */
function targetFolder(file: string, spec: string): string | null {
  if (!spec.startsWith(".")) return null;
  const abs = resolve(dirname(file), spec);
  const rel = abs.slice(src.length + 1);
  return rel.split("/")[0].replace(/\.ts$/, "");
}

function violations(folder: string, allowed: string[], banObsidian = false): string[] {
  const hits: string[] = [];
  for (const f of walk(join(src, folder))) {
    for (const spec of specs(readFileSync(f, "utf8"))) {
      if (banObsidian && spec === "obsidian") hits.push(`${f}: obsidian`);
      const t = targetFolder(f, spec);
      if (t === null || t === folder) continue;
      if (!allowed.includes(t)) hits.push(`${f}: ${spec}`);
    }
  }
  return hits;
}

describe("layering", () => {
  it("core/ imports nothing from feature folders, vault/, edits/, main or obsidian", () => {
    expect(violations("core", [], true)).toEqual([]);
  });

  // Known, deliberate edges today (to be untangled later): vault/pluginData imports the glossary barrel;
  // edits/ imports panel/gestures/dragDrop (types), panel/menus/dialogs, bookCreation/pageCreation and
  // bookCreation/missingPage.
  it("vault/ imports only core/ (and the glossary barrel)", () => {
    expect(violations("vault", ["core", "glossary"])).toEqual([]);
  });

  it("edits/ imports only core/, vault/ (plus known panel/ and bookCreation/ edges)", () => {
    expect(violations("edits", ["core", "vault", "panel", "bookCreation"])).toEqual([]);
  });

  it("vault/ and edits/ do not reach into library/, explode/, titles/, settings/ or main", () => {
    for (const d of ["vault", "edits"]) {
      expect(violations(d, ["core", "vault", "edits", "glossary", "panel", "bookCreation"])).toEqual([]);
    }
  });

  it("src/ has no import cycles", () => {
    const files = walk(src);
    const graph = new Map<string, string[]>();
    for (const f of files) {
      const deps: string[] = [];
      for (const s of specs(readFileSync(f, "utf8"))) {
        if (!s.startsWith(".")) continue;
        const r = resolveSpec(f, s);
        if (r) deps.push(r);
      }
      graph.set(f, deps);
    }
    const state = new Map<string, 1 | 2>();
    const stack: string[] = [];
    const cycles: string[] = [];
    const visit = (f: string): void => {
      state.set(f, 1);
      stack.push(f);
      for (const d of graph.get(f) ?? []) {
        if (state.get(d) === 1) cycles.push([...stack.slice(stack.indexOf(d)), d].map((x) => x.slice(src.length + 1)).join(" > "));
        else if (!state.has(d)) visit(d);
      }
      stack.pop();
      state.set(f, 2);
    };
    for (const f of files) if (!state.has(f)) visit(f);
    expect(cycles).toEqual([]);
  });
});
