import { describe, expect, it } from "vitest";
import { parseBookspace, walkEntries, type Entry } from "../../src/core/parser";
import { aliasSafe, planTitleRefresh, type TitleLookup } from "../../src/titles/refreshTitles";

const byLink = (map: Record<string, string>): TitleLookup => (e) => {
  const t = e.target;
  const key = t?.kind === "md" ? t.path : t?.kind === "wikilink" ? t.link : "";
  return key in map ? map[key] : null;
};
const run = (text: string, map: Record<string, string>) => planTitleRefresh(text, byLink(map));

describe("md links", () => {
  it("replaces the link text and keeps path and title suffix", () => {
    const r = run('- [Old](./a.md "tip")\n', { "./a.md": "New" });
    expect(r.text).toBe('- [New](./a.md "tip")\n');
    expect(r.changes).toEqual([{ line: 0, from: "Old", to: "New", kind: "retitle" }]);
  });
  it("escapes brackets and backslashes", () => {
    expect(run("- [x](a.md)\n", { "a.md": "A [b] c\\d" }).text).toBe("- [A \\[b\\] c\\\\d](a.md)\n");
  });
  it("leaves an already-correct escaped title alone", () => {
    expect(run("- [A \\[b\\]](a.md)\n", { "a.md": "A [b]" }).changes).toEqual([]);
  });
  it("keeps parentheses in the path", () => {
    expect(run("- [x](./a_(b).md)\n", { "./a_(b).md": "Y" }).text).toBe("- [Y](./a_(b).md)\n");
  });
  it("unicode, quotes and pipes are kept in md text", () => {
    expect(run("- [x](a.md)\n", { "a.md": 'Café "q" | 日本' }).text).toBe('- [Café "q" | 日本](a.md)\n');
  });
});

describe("wikilinks", () => {
  it("drops the alias of a resolved link", () => {
    const r = run("- [[Note|Old]]\n", { Note: "New" });
    expect(r.text).toBe("- [[Note]]\n");
    expect(r.changes).toEqual([{ line: 0, from: "[[Note|Old]]", to: "[[Note]]", kind: "dropAlias" }]);
  });
  it("keeps folder path, heading and block suffixes exactly", () => {
    expect(run("- [[a/Note#Intro|X]]\n- [[Note#^abc|Y]]\n- [[a b/N#H 1#H2|Z]]\n", { "a/Note": "T", Note: "T", "a b/N": "T" }).text).toBe(
      "- [[a/Note#Intro]]\n- [[Note#^abc]]\n- [[a b/N#H 1#H2]]\n",
    );
  });
  it("a bare link is never touched, whatever the page title", () => {
    for (const t of ["T", "Note", "note", "A|B [c]\n d"]) {
      expect(run("- [[dir/Note#Head]]\n", { "dir/Note": t })).toEqual({ text: "- [[dir/Note#Head]]\n", changes: [] });
      expect(run("- [[Note#^abc]]\n", { Note: t }).changes).toEqual([]);
    }
  });
  it("an empty alias on a resolved link is normalised to bare", () => {
    const r = run("- [[Note|]]\n", { Note: "X" });
    expect(r.text).toBe("- [[Note]]\n");
    expect(r.changes[0].kind).toBe("dropAlias");
  });
  it("an unresolved link keeps its alias, empty or not", () => {
    const t = "- [[Gone|Old]]\n- [[Gone2|]]\n";
    expect(run(t, {})).toEqual({ text: t, changes: [] });
  });
  it("drops the alias even when it matches the title or the title is odd", () => {
    expect(run("- [[Note|Same]]\n", { Note: "Same" }).text).toBe("- [[Note]]\n");
    expect(run("- [[Note|x]]\n", { Note: "A|B [c]\n d" }).text).toBe("- [[Note]]\n");
    expect(run("- [[Note|x]]\n", { Note: "" }).text).toBe("- [[Note]]\n");
  });
  it("aliasSafe still sanitises", () => {
    expect(aliasSafe("  a \t\n b |[]")).toBe("a b");
  });
});

describe("mixed documents", () => {
  it("reports each kind and changes only what it should", () => {
    const t = "- [[A]]\n- [[B|]]\n- [[C|c]]\n- [d](d.md)\n- [[U|u]]\n";
    const m = { A: "AA", B: "BB", C: "CC", "d.md": "DD" };
    const r = run(t, m);
    expect(r.text).toBe("- [[A]]\n- [[B]]\n- [[C]]\n- [DD](d.md)\n- [[U|u]]\n");
    expect(r.changes.map((c) => c.kind)).toEqual(["dropAlias", "dropAlias", "retitle"]);
    expect(run(r.text, m).changes).toEqual([]);
  });
});

describe("skips", () => {
  it("empty or whitespace-only titles leave markdown text alone", () => {
    expect(run("- [b](b.md)\n- [c](c.md)\n", { "c.md": "  \n ", "b.md": "" }).changes).toEqual([]);
  });
  it("stubs, external, missing, parts, separators, frontmatter, fences, comments", () => {
    const t = [
      "---", "bookspaceTitle: [[X]]", "---", "# Part [[X]]", "---", "- Stub", "- [e](https://x.org)",
      "- [Gone](gone.md)", "```", "- [[X]]", "```", "<!--", "- [[X]]", "-->", "- [[X]] trailing",
    ].join("\n");
    const lookup: TitleLookup = (e) => (e.title === "Gone" ? null : "ZZZ");
    expect(planTitleRefresh(t, lookup).text).toBe(t);
  });
  it("never calls lookup for stubs or external links", () => {
    const seen: Entry[] = [];
    planTitleRefresh("- Stub\n- [e](http://x.y)\n- [[A]]\n", (e) => (seen.push(e), null));
    expect(seen.map((e) => e.title)).toEqual(["A"]);
  });
});

describe("layout is preserved", () => {
  it("CRLF, mixed endings and no trailing newline", () => {
    const t = "- [[A|a]]\r\n  - [b](b.md)\n\t- [[C|c]]";
    expect(run(t, { A: "AA", "b.md": "BB", C: "CC" }).text).toBe("- [[A]]\r\n  - [BB](b.md)\n\t- [[C]]");
  });
  it("indentation, bullets and trailing whitespace", () => {
    const t = "* [[A|a]]  \n    + [x](b.md)\t\n";
    expect(run(t, { A: "Z", "b.md": "Y" }).text).toBe("* [[A]]  \n    + [Y](b.md)\t\n");
  });
  it("BOM before frontmatter", () => {
    const t = "﻿---\nbookspaceVersion: 1\n---\n- [[A|a]]\n";
    expect(run(t, { A: "Z" }).text).toBe("﻿---\nbookspaceVersion: 1\n---\n- [[A]]\n");
  });
  it("is idempotent", () => {
    const t = "- [[A|a]]\n- [x](b.md)\n  - [[C|c]]\n";
    const m = { A: "Z", "b.md": "Y [1]", C: "Q|R" };
    const once = run(t, m);
    expect(once.changes.length).toBe(3);
    expect(once.text).toBe("- [[A]]\n- [Y \\[1\\]](b.md)\n  - [[C]]\n");
    expect(run(once.text, m)).toEqual({ text: once.text, changes: [] });
  });
});

// ------------------------------------------------------------------- fuzz
function rng(seed: number) {
  let s = seed;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}
const TITLES = ["Alpha", "Be [ta]", "C|d", "  ", "", "Café", 'Q "x"', "a\nb", "Note", "x\\y", "日本"];

function randomDoc(r: () => number): string {
  const eol = r() < 0.3 ? "\r\n" : "\n";
  const lines: string[] = r() < 0.4 ? ["---", "bookspaceVersion: 1", "---", ""] : [];
  for (let i = 0; i < 4 + Math.floor(r() * 12); i++) {
    const ind = ["", "  ", "    ", "\t"][Math.floor(r() * 4)];
    const k = Math.floor(r() * 9);
    const n = Math.floor(r() * 4);
    const forms = [
      `# Part ${n}`, "---", `${ind}- Stub ${n}`, `${ind}- [[N${n}]]`, `${ind}- [[d/N${n}#h|Old ${n}]]`,
      `${ind}- [T${n}](./p${n}.md "t")`, `${ind}* [T${n}](https://e.org/${n})`, `${ind}- [[N${n}|N${n}]]`, `${ind}- [x](./p${n}.md)`,
    ];
    lines.push(forms[k]);
  }
  return lines.join(eol) + (r() < 0.5 ? eol : "");
}

describe("fuzz", () => {
  it("only changed entry lines differ, structure kept, second run empty", () => {
    for (let seed = 1; seed <= 300; seed++) {
      const r = rng(seed);
      const text = randomDoc(r);
      const lookup: TitleLookup = (e) => {
        const key = e.target?.kind === "md" ? e.target.path : e.target?.kind === "wikilink" ? e.target.link : "";
        let h = 0;
        for (const c of key + seed) h = (h * 31 + c.charCodeAt(0)) >>> 0;
        return h % 7 === 0 ? null : TITLES[h % TITLES.length];
      };
      const plan = planTitleRefresh(text, lookup);
      const a = text.split(/(\r?\n)/);
      const b = plan.text.split(/(\r?\n)/);
      expect(b.length).toBe(a.length);
      const changed = new Set(plan.changes.map((c) => c.line * 2));
      walkEntries(parseBookspace(text).nodes, (e) => {
      if (e.target?.kind !== "wikilink" || lookup(e) !== null) return;
      expect(b[e.line * 2]).toBe(a[e.line * 2]); // unresolved: alias kept
    });
    a.forEach((l, i) => (changed.has(i) ? expect(b[i]).not.toBe(l) : expect(b[i]).toBe(l)));
      const shape = (t: string) => {
        const out: string[] = [];
        const book = parseBookspace(t);
        const walk = (nodes: typeof book.nodes, d: number) =>
          nodes.forEach((n) => {
            if (n.type !== "entry") return void out.push(n.type + n.line);
            out.push(`${d}:${n.line}:${JSON.stringify(n.target)}`);
            walk(n.children, d + 1);
          });
        walk(book.nodes, 0);
        walkEntries(book.nodes, () => {});
        return out;
      };
      expect(shape(plan.text)).toEqual(shape(text));
      expect(planTitleRefresh(plan.text, lookup)).toEqual({ text: plan.text, changes: [] });
    }
  });
});
