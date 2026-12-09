// An in-memory stand-in for Obsidian's `App`: vault, metadata cache, workspace, file manager.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { TAbstractFile, TFile, TFolder, normalizePath } from "./obsidian";

let clock = 1000;
const stamp = (f: TFile, data: string) => void (f.stat = { mtime: ++clock, ctime: clock, size: data.length });
import { parseSimpleYaml } from "../../src/core/frontmatter";

type Cb = (...a: any[]) => void;

class Emitter {
  private subs = new Map<string, Set<Cb>>();
  on(name: string, cb: Cb) {
    if (!this.subs.has(name)) this.subs.set(name, new Set());
    this.subs.get(name)!.add(cb);
    return { off: () => this.subs.get(name)?.delete(cb) };
  }
  trigger(name: string, ...args: any[]): void {
    for (const cb of [...(this.subs.get(name) ?? [])]) cb(...args);
  }
}

export class FakeVault extends Emitter {
  private files = new Map<string, TAbstractFile>();
  private text = new Map<string, string>();
  private root = new TFolder("", this);
  constructor(private name = "Vault") {
    super();
    this.files.set("", this.root);
  }
  getName(): string { return this.name; }
  getRoot(): TFolder { return this.root; }
  getAbstractFileByPath(p: string): TAbstractFile | null { return this.files.get(normalizePath(p)) ?? null; }
  getAllLoadedFiles(): TAbstractFile[] { return [...this.files.values()]; }
  getFiles(): TFile[] {
    return [...this.files.values()].filter((f): f is TFile => f instanceof TFile);
  }
  getMarkdownFiles(): TFile[] {
    return [...this.files.values()].filter((f): f is TFile => f instanceof TFile && f.extension === "md");
  }
  private link(f: TAbstractFile): void {
    const dir = f.path.includes("/") ? f.path.slice(0, f.path.lastIndexOf("/")) : "";
    const parent = this.folder(dir);
    f.parent = parent;
    parent.children.push(f);
    this.files.set(f.path, f);
  }
  private folder(path: string): TFolder {
    const have = this.files.get(path);
    if (have instanceof TFolder) return have;
    const f = new TFolder(path, this);
    this.link(f);
    return f;
  }
  async createFolder(path: string): Promise<TFolder> {
    const f = this.folder(normalizePath(path));
    this.trigger("create", f);
    return f;
  }
  async create(path: string, data: string): Promise<TFile> {
    const p = normalizePath(path);
    if (this.files.has(p)) throw new Error("File already exists.");
    const f = new TFile(p, this);
    this.link(f);
    this.text.set(p, data);
    stamp(f, data);
    this.trigger("create", f);
    return f;
  }
  async read(f: TFile): Promise<string> { return this.text.get(f.path) ?? ""; }
  async cachedRead(f: TFile): Promise<string> { return this.read(f); }
  async modify(f: TFile, data: string): Promise<void> {
    this.text.set(f.path, data);
    stamp(f, data);
    this.trigger("modify", f);
  }
  async process(f: TFile, fn: (data: string) => string): Promise<string> {
    const next = fn(this.text.get(f.path) ?? "");
    if (next !== this.text.get(f.path)) await this.modify(f, next);
    return next;
  }
  async delete(f: TAbstractFile): Promise<void> {
    this.files.delete(f.path);
    this.text.delete(f.path);
    f.parent?.children.splice(f.parent.children.indexOf(f), 1);
    this.trigger("delete", f);
  }
  async rename(f: TAbstractFile, to: string): Promise<void> {
    const old = f.path;
    const body = this.text.get(old);
    this.files.delete(old);
    this.text.delete(old);
    f.parent?.children.splice(f.parent.children.indexOf(f), 1);
    f.path = normalizePath(to);
    this.link(f);
    if (body !== undefined) this.text.set(f.path, body);
    this.trigger("rename", f, old);
  }
  /** Test setup: add a file without events. */
  seed(path: string, data: string): TFile {
    const f = new TFile(normalizePath(path), this);
    this.link(f);
    this.text.set(f.path, data);
    stamp(f, data);
    return f;
  }
  content(path: string): string | undefined { return this.text.get(path); }
}

const splitFrontmatter = (text: string) => {
  const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  return m ? { fm: m[1], body: text.slice(m[0].length) } : { fm: null, body: text };
};

/** Inline `#tags` as Obsidian's cache lists them: not in the frontmatter, fenced blocks or inline code; with positions. */
function inlineTags(text: string): { tag: string; position: any }[] {
  const blank = (m: string) => m.replace(/[^\n]/g, " ");
  const masked = text
    .replace(/^---\r?\n[\s\S]*?\r?\n---/, blank)
    .replace(/```[\s\S]*?```/g, blank)
    .replace(/`[^`\n]*`/g, blank);
  const out: { tag: string; position: any }[] = [];
  for (const m of masked.matchAll(/(?<!\S)#([\p{L}\p{N}_/-]*[\p{L}_/-][\p{L}\p{N}_/-]*)/gu)) {
    const before = text.slice(0, m.index).split("\n");
    const start = { line: before.length - 1, col: before[before.length - 1].length, offset: m.index! };
    out.push({ tag: m[0], position: { start, end: { ...start, col: start.col + m[0].length, offset: start.offset + m[0].length } } });
  }
  return out;
}

const pos = (text: string, from: number, to: number) => {
  const at = (offset: number) => {
    const lines = text.slice(0, offset).split("\n");
    return { line: lines.length - 1, col: lines[lines.length - 1].length, offset };
  };
  return { start: at(from), end: at(to) };
};

const blockType = (first: string, count: number): string => {
  if (count === 1 && /^#{1,6}\s/.test(first)) return "heading";
  if (/^>\s*\[!/.test(first)) return "callout";
  if (/^>/.test(first)) return "blockquote";
  return /^\s*([-*+]|\d+\.)\s/.test(first) ? "list" : "paragraph";
};

/** Sections (with offsets) and headings as Obsidian's cache lists them: runs of non-blank lines; a heading line is its own section. */
function blocksOf(text: string, fm: string | null) {
  const sections: any[] = [];
  const headings: any[] = [];
  let offset = 0;
  if (fm !== null) {
    const end = text.match(/^---\r?\n[\s\S]*?\r?\n---/)![0].length;
    sections.push({ type: "yaml", position: pos(text, 0, end) });
    offset = end;
  }
  type Run = { from: number; to: number; first: string; n: number };
  let run = null as Run | null;
  const flush = () => {
    if (!run) return;
    const type = blockType(run.first, run.n);
    const position = pos(text, run.from, run.to);
    sections.push({ type, position });
    const h = run.first.match(/^(#{1,6})\s+(.*)$/);
    if (type === "heading" && h) headings.push({ heading: h[2], level: h[1].length, position });
    run = null;
  };
  for (const line of text.slice(offset).split("\n")) {
    const from = text.indexOf(line, offset);
    const isHeading = /^#{1,6}\s/.test(line);
    if (!line.trim() || (isHeading && run) || (run && /^#{1,6}\s/.test(run.first))) flush();
    offset = from + line.length;
    if (!line.trim() || /^---\s*$/.test(line) && !run && sections.length === 0) continue;
    run = run ? { ...run, to: offset, n: run.n + 1 } : { from, to: offset, first: line, n: 1 };
  }
  flush();
  return { sections, headings };
}

export class FakeMetadataCache extends Emitter {
  constructor(private vault: FakeVault) { super(); }
  /** Computed live from the file text, as if Obsidian had already re-indexed. */
  getFileCache(f: TFile): any {
    if (f.extension !== "md") return null;
    const text = this.vault.content(f.path);
    if (text === undefined) return null;
    const { fm } = splitFrontmatter(text);
    const { sections, headings } = blocksOf(text, fm);
    return { sections, headings, frontmatterPosition: sections[0]?.type === "yaml" ? sections[0].position : undefined, tags: inlineTags(text), frontmatter: fm !== null ? parseSimpleYaml(fm.split(/\r?\n/)) : undefined };
  }
  getFirstLinkpathDest(link: string, _source: string): TFile | null {
    const target = normalizePath(link.split("#")[0].split("|")[0]);
    const files = this.vault.getFiles().sort((a, b) => a.path.localeCompare(b.path));
    const want = target.replace(/\.md$/i, "").toLowerCase();
    const stem = (f: TFile) => (f.extension === "md" ? f.path.replace(/\.md$/i, "") : f.path).toLowerCase();
    const leaf = (f: TFile) => (f.extension === "md" ? f.basename : f.name).toLowerCase();
    return files.find((f) => stem(f) === want) ?? files.find((f) => leaf(f) === want.split("/").pop()) ?? null;
  }
}

export class FakeWorkspace extends Emitter {
  layoutReady = true;
  private active: TFile | null = null;
  leaves = new Map<string, any[]>();
  opened: TFile[] = [];
  revealed: any[] = [];
  private readyCbs: (() => void)[] = [];
  /** Runs now when `layoutReady`, else when `fireLayoutReady` is called. */
  onLayoutReady(cb: () => void): void { this.layoutReady ? cb() : this.readyCbs.push(cb); }
  fireLayoutReady(): void { this.layoutReady = true; this.readyCbs.splice(0).forEach((cb) => cb()); }
  leftSplit = { collapsed: 0, collapse() { this.collapsed++; } };
  getActiveFile(): TFile | null { return this.active; }
  /** Open a file as the user would: it becomes active and `file-open` fires. */
  open(f: TFile | null): void {
    this.active = f;
    this.trigger("file-open", f);
  }
  getLeavesOfType(t: string): any[] { return this.leaves.get(t) ?? []; }
  /** Test setup: a leaf of a view type, as Obsidian's layout restore would list it. */
  addLeaf(t: string, leaf: any): void { this.leaves.set(t, [...(this.leaves.get(t) ?? []), leaf]); }
  async revealLeaf(l: any): Promise<void> { this.revealed.push(l); }
  /** What was opened with which options, and which view states were set. */
  openOpts: any[] = [];
  viewStates: any[] = [];
  activeView: any = null;
  activated: any[] = [];
  /** Recorded only: opening does not change the active file (call `open` for that). */
  getLeaf(how?: boolean | string) {
    const leaf: any = {
      how,
      openFile: async (f: TFile, opts?: any) => void (this.opened.push(f), this.openOpts.push(opts)),
      setViewState: async (s: any) => void this.viewStates.push(s),
    };
    return leaf;
  }
  rightLeaves: any[] = [];
  rightSplit = { collapsed: 0, collapse() { this.collapsed++; } };
  /** A fresh right-sidebar leaf, recorded; its view states are recorded in `viewStates`. */
  getRightLeaf(_split: boolean) {
    const leaf: any = { setViewState: async (s: any) => void this.viewStates.push(s) };
    this.rightLeaves.push(leaf);
    return leaf;
  }
  getMostRecentLeaf(): any { return this.activeView ? { view: this.activeView } : null; }
  linksOpened: { link: string; from: string }[] = [];
  async openLinkText(link: string, from: string): Promise<void> { this.linksOpened.push({ link, from }); }
  getActiveViewOfType(cls: any): any { return this.activeView instanceof cls ? this.activeView : null; }
  setActiveLeaf(leaf: any): void { this.activated.push(leaf); }
}

export class FakeApp {
  vault: FakeVault;
  metadataCache: FakeMetadataCache;
  workspace = new FakeWorkspace();
  device = new Map<string, unknown>();
  markdownLinks = false;
  fileManager: any;
  constructor(files: Record<string, string> = {}, vaultName = "Vault") {
    this.vault = new FakeVault(vaultName);
    this.metadataCache = new FakeMetadataCache(this.vault);
    for (const [p, c] of Object.entries(files)) this.vault.seed(p, c);
    this.fileManager = {
      /** Rename and rewrite links to the file in every Markdown file, as Obsidian does. */
      renameFile: async (f: TFile, to: string) => {
        const oldBase = f.basename, oldName = f.name;
        await this.vault.rename(f, to);
        for (const m of this.vault.getMarkdownFiles()) {
          const t = this.vault.content(m.path);
          if (t === null || t === undefined) continue;
          const next = t.split(`[[${oldBase}]]`).join(`[[${f.basename}]]`).split(`(./${oldName})`).join(`(./${f.name})`);
          if (next !== t) await this.vault.modify(m, next);
        }
      },
      processFrontMatter: (f: TFile, fn: (fm: Record<string, unknown>) => void) => this.processFrontMatter(f, fn),
      generateMarkdownLink: (f: TFile, _src: string, _sub?: string, alias?: string) =>
        this.markdownLinks
          ? `[${alias ?? f.basename}](${encodeURI(f.path)})`
          : `[[${f.extension === "md" ? f.basename : f.name}${alias ? `|${alias}` : ""}]]`,
    };
  }
  loadLocalStorage(k: string): unknown { return this.device.get(k) ?? null; }
  saveLocalStorage(k: string, v: unknown): void { v === null ? this.device.delete(k) : this.device.set(k, v); }

  private async processFrontMatter(f: TFile, fn: (fm: Record<string, unknown>) => void): Promise<void> {
    const { fm, body } = splitFrontmatter(this.vault.content(f.path) ?? "");
    const data = fm === null ? {} : parseSimpleYaml(fm.split(/\r?\n/));
    fn(data);
    const lines = Object.entries(data).map(([k, v]) =>
      Array.isArray(v) ? `${k}:\n${v.map((x) => `  - ${x}`).join("\n")}` : `${k}: ${typeof v === "string" && /[:#]/.test(v) ? JSON.stringify(v) : v}`,
    );
    await this.vault.modify(f, `---\n${lines.join("\n")}\n---\n${body}`);
  }
}
