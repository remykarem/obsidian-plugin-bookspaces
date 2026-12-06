// A vault of books for the imported-glossary tests: A (Alpha) imports B (Beta); C (Gamma) exists for cycles.
import type { TFile } from "obsidian";
import { FakeApp } from "../helpers/fakeApp";
import { loadBooks } from "../../src/vault/books";

export const manifest = (title: string, fm: string, pages: string[]) =>
  `---\nbookspaceVersion: 1\nbookspaceTitle: "${title}"\n${fm}\n---\n\n${pages.map((p) => `- [[${p}]]`).join("\n")}\n`;

export interface WorldOpts {
  aFm?: string;
  bFm?: string;
  cFm?: string;
  files?: Record<string, string>;
}

export const file = (app: FakeApp, p: string) => app.vault.getAbstractFileByPath(p) as TFile;

export function makeWorld(o: WorldOpts = {}): FakeApp {
  return new FakeApp(
    {
      "A/BOOKSPACE.md": manifest("Alpha", o.aFm ?? "bookspaceImportGlossary: [B]", ["A1", "A2"]),
      "A/A1.md": "# A1\n\nA **cache** is local. The router and a proxy are used here.\n",
      "A/A2.md": "# A2\n\nPlain text about the router.\n",
      "B/BOOKSPACE.md": manifest("Beta", o.bFm ?? "", ["B1", "B2"]),
      "B/B1.md": "# B1\n\n**router** — routes packets.\n\n**cache** — the beta cache.\n\n**switch** — never mentioned in A.\n",
      "B/B2.md": "# B2\n\n**proxy** — forwards requests.\n",
      "B/BOOKSPACE_CONCEPTS.md": "- **gateway** — joins networks\n- **latency**\n",
      "C/BOOKSPACE.md": manifest("Gamma", o.cFm ?? "", ["C1"]),
      "C/C1.md": "# C1\n\n**gamma ray** — a ray.\n",
      ...o.files,
    },
    "Test Vault",
  );
}

export const load = (app: FakeApp) => loadBooks(app as never);
