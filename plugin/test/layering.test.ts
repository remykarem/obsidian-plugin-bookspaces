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

  it("only the index of core/relations is imported from outside it", () => {
    const hits: string[] = [];
    for (const f of walk(src).filter((x) => !x.includes("/core/relations/"))) {
      for (const s of specs(readFileSync(f, "utf8"))) if (/core\/relations\/(?!index$)/.test(s)) hits.push(`${f}: ${s}`);
    }
    expect(hits).toEqual([]);
  });

  it("core/relations imports only other files of core/ (never obsidian, vault or a feature folder)", () => {
    const hits: string[] = [];
    for (const f of walk(join(src, "core", "relations"))) {
      for (const s of specs(readFileSync(f, "utf8"))) {
        if (!s.startsWith(".")) hits.push(`${f}: ${s}`);
        else if (!resolve(dirname(f), s).startsWith(join(src, "core"))) hits.push(`${f}: ${s}`);
      }
    }
    expect(hits).toEqual([]);
  });

  it("vault/ imports only core/", () => {
    expect(violations("vault", ["core"])).toEqual([]);
  });

  it("edits/ imports only core/ and vault/", () => {
    expect(violations("edits", ["core", "vault"])).toEqual([]);
  });

  it("storage/ imports nothing", () => {
    expect(violations("storage", [], true)).toEqual([]);
  });

  it("progress/ imports only core/ and storage/, never panel/", () => {
    expect(violations("progress", ["core", "storage"])).toEqual([]);
  });

  it("tags/ imports only core/, vault/ and glossary/, never panel/", () => {
    expect(violations("tags", ["core", "vault", "glossary"])).toEqual([]);
  });

  it("quotes/ imports only core/, vault/ and glossary/, never panel/", () => {
    expect(violations("quotes", ["core", "vault", "glossary"])).toEqual([]);
  });

  it("concepts/ imports only core/, vault/ and glossary/, never panel/ or flashcards/", () => {
    expect(violations("concepts", ["core", "vault", "glossary"])).toEqual([]);
  });

  it("glossary/ reads the concepts file through core/concepts, never importing concepts/", () => {
    expect(violations("glossary", ["core", "vault", "storage"])).toEqual([]);
  });

  it("flashcards/ imports only core/, vault/, glossary/, quotes/ and concepts/ (its card sources), never panel/", () => {
    expect(violations("flashcards", ["core", "vault", "glossary", "quotes", "concepts"])).toEqual([]);
  });

  it("only main.ts imports flashcards/, and only through its index", () => {
    const hits: string[] = [];
    for (const f of walk(src).filter((x) => !x.includes("/flashcards/"))) {
      for (const s of specs(readFileSync(f, "utf8"))) if (/flashcards\//.test(s) && !/flashcards\/index$/.test(s)) hits.push(`${f}: ${s}`);
      if (!f.endsWith("/main.ts") && specs(readFileSync(f, "utf8")).some((s) => /(^|\/)flashcards$/.test(s))) hits.push(`${f}: imports flashcards`);
    }
    expect(hits).toEqual([]);
  });

  it("termMarks/ imports only core/, vault/, glossary/ and storage/, never panel/", () => {
    expect(violations("termMarks", ["core", "vault", "glossary", "storage"])).toEqual([]);
  });

  it("pageGlossary/ imports only core/, vault/, glossary/, termMarks/ and storage/, never panel/", () => {
    expect(violations("pageGlossary", ["core", "vault", "glossary", "termMarks", "storage"])).toEqual([]);
  });

  it("related/ imports only core/, vault/ and glossary/, never panel/ or termMarks/", () => {
    expect(violations("related", ["core", "vault", "glossary"])).toEqual([]);
  });

  it("only main.ts imports related/, and only through its index", () => {
    const hits: string[] = [];
    for (const f of walk(src).filter((x) => !x.includes("/related/"))) {
      for (const s of specs(readFileSync(f, "utf8"))) {
        if (targetFolder(f, s) !== "related") continue;
        if (!f.endsWith("/main.ts") || !/^\.\/related(\/index)?$/.test(s)) hits.push(`${f}: ${s}`);
      }
    }
    expect(hits).toEqual([]);
  });

  it("relations/ imports only core/, vault/, glossary/ and storage/, never panel/, related/, quotes/, concepts/ or flashcards/", () => {
    expect(violations("relations", ["core", "vault", "glossary", "storage"])).toEqual([]);
  });

  it("only main.ts imports relations/, and only through its index", () => {
    const hits: string[] = [];
    for (const f of walk(src).filter((x) => !x.includes("/relations/") || x.includes("/core/relations/"))) {
      for (const s of specs(readFileSync(f, "utf8"))) {
        if (targetFolder(f, s) !== "relations") continue;
        if (!f.endsWith("/main.ts") || !/^\.\/relations(\/index)?$/.test(s)) hits.push(`${f}: ${s}`);
      }
    }
    expect(hits).toEqual([]);
  });

  it("settings/ never imports panel/", () => {
    expect(violations("settings", ["core", "vault", "glossary", "termMarks", "pageGlossary", "storage"])).toEqual([]);
  });

  it("settings/ never imports relations/ (the Relations settings use core/ only)", () => {
    const hits: string[] = [];
    for (const f of walk(join(src, "settings"))) for (const s of specs(readFileSync(f, "utf8"))) if (targetFolder(f, s) === "relations") hits.push(`${f}: ${s}`);
    expect(hits).toEqual([]);
  });

  it("core/patternTemplate.ts is generic: it imports nothing", () => {
    expect(specs(readFileSync(join(src, "core", "patternTemplate.ts"), "utf8"))).toEqual([]);
  });

  it("split/ imports only core/, vault/, edits/, bookCreation/ and explode/, never panel/", () => {
    expect(violations("split", ["core", "vault", "edits", "bookCreation", "explode"])).toEqual([]);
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
