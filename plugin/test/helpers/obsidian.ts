// A fake `obsidian` module for DOM-level tests (vitest aliases "obsidian" to this file).
// It implements only what src/ imports, and records side effects so tests can assert on them.
/* eslint-disable @typescript-eslint/no-explicit-any */

// ------------------------------------------------------------------ HTMLElement helpers Obsidian adds
type ElInfo = string | { cls?: string | string[]; text?: string; attr?: Record<string, string>; type?: string; value?: string };

function applyInfo(el: HTMLElement, info?: ElInfo): void {
  if (info === undefined) return;
  if (typeof info === "string") return void (el.className = info);
  if (info.cls) el.className = Array.isArray(info.cls) ? info.cls.join(" ") : info.cls;
  if (info.text !== undefined) el.textContent = info.text;
  if (info.type !== undefined) el.setAttribute("type", info.type);
  if (info.value !== undefined) (el as HTMLInputElement).value = info.value;
  for (const [k, v] of Object.entries(info.attr ?? {})) el.setAttribute(k, v);
}

const helpers: Record<string, (this: HTMLElement, ...a: any[]) => any> = {
  createEl(tag: string, info?: ElInfo) {
    const el = (this.ownerDocument ?? document).createElement(tag);
    applyInfo(el, info);
    this.appendChild(el);
    return el;
  },
  createDiv(info?: ElInfo) {
    return (this as any).createEl("div", info);
  },
  createSpan(info?: ElInfo) {
    return (this as any).createEl("span", info);
  },
  empty() {
    while (this.firstChild) this.removeChild(this.firstChild);
  },
  addClass(...c: string[]) {
    this.classList.add(...c);
  },
  removeClass(...c: string[]) {
    this.classList.remove(...c);
  },
  toggleClass(c: string, on: boolean) {
    this.classList.toggle(c, on);
  },
  hasClass(c: string) {
    return this.classList.contains(c);
  },
  setText(t: string) {
    this.textContent = t;
  },
  setAttr(k: string, v: string) {
    this.setAttribute(k, v);
  },
  getAttr(k: string) {
    return this.getAttribute(k);
  },
};

if (typeof HTMLElement !== "undefined") {
  for (const [name, fn] of Object.entries(helpers)) {
    Object.defineProperty(HTMLElement.prototype, name, { value: fn, configurable: true, writable: true });
  }
  if (!Element.prototype.scrollIntoView) Element.prototype.scrollIntoView = () => {};
}

// ------------------------------------------------------------------ small utilities
export function debounce<T extends (...a: any[]) => any>(fn: T, timeout = 0, resetTimer = false) {
  let t: ReturnType<typeof setTimeout> | undefined;
  let last: any[] = [];
  const run = (...a: any[]) => {
    last = a;
    if (t !== undefined && resetTimer) clearTimeout(t);
    if (t === undefined || resetTimer) {
      t = setTimeout(() => {
        t = undefined;
        fn(...last);
      }, timeout);
    }
  };
  return Object.assign(run, { cancel: () => (t !== undefined && clearTimeout(t), (t = undefined)), run: run });
}

/** Like Obsidian's: inline tags, then the frontmatter `tags` (a list, or a string split on commas and spaces), each with a leading `#`. */
export function getAllTags(cache: any): string[] | null {
  const fm = cache.frontmatter?.tags ?? cache.frontmatter?.tag;
  const listed: string[] = Array.isArray(fm) ? fm.map(String) : typeof fm === "string" ? fm.split(/[,\s]+/) : [];
  const out = [
    ...(cache.tags ?? []).map((t: any) => t.tag as string),
    ...listed.filter(Boolean).map((t) => (t.startsWith("#") ? t : `#${t}`)),
  ];
  return out.length ? out : null;
}

/** Like Obsidian's: a ctrl (or, on a Mac, cmd) click. */
export const Keymap = { isModEvent: (e: any): boolean => !!(e?.ctrlKey || e?.metaKey) };

export const normalizePath = (p: string): string => p.replace(/[\\/]+/g, "/").replace(/^\/+|\/+$/g, "");

export function setIcon(el: HTMLElement, name: string): void {
  el.setAttribute("data-icon", name);
}

/** Icon names the fake knows; tests may change it. */
export const iconIds: string[] = ["lucide-circle-help", "lucide-help-circle"];
export const getIconIds = (): string[] => iconIds;

/** Stands in for the CodeMirror field holding the editor's file; tests provide it with `.init`. */
export const editorInfoField: any = { __fake: true };

/** Settable from tests. Defaults: desktop. */
export const Platform = { isMobile: false, isPhone: false, isDesktop: true, isTablet: false };
export function setPlatform(kind: "desktop" | "phone"): void {
  Platform.isDesktop = kind === "desktop";
  Platform.isMobile = Platform.isPhone = kind === "phone";
}

export class Notice {
  static messages: string[] = [];
  constructor(public message: string) {
    Notice.messages.push(message);
  }
  setMessage(): this {
    return this;
  }
  hide(): void {}
}

// ------------------------------------------------------------------ menu
export class MenuItem {
  title = "";
  icon: string | null = null;
  checked: boolean | null = null;
  disabled = false;
  warning = false;
  callback: (() => unknown) | null = null;
  setTitle(t: string) { this.title = t; return this; }
  setIcon(i: string | null) { this.icon = i; return this; }
  setChecked(c: boolean | null) { this.checked = c; return this; }
  setDisabled(d: boolean) { this.disabled = d; return this; }
  setWarning(w: boolean) { this.warning = w; return this; }
  onClick(cb: () => unknown) { this.callback = cb; return this; }
}

export class Menu {
  /** Every menu shown since the last `Menu.reset()`. */
  static shown: Menu[] = [];
  static reset(): void { Menu.shown = []; }
  static get last(): Menu | undefined { return Menu.shown[Menu.shown.length - 1]; }
  items: (MenuItem | "separator")[] = [];
  at: { x: number; y: number } | null = null;
  addItem(cb: (i: MenuItem) => void): this {
    const i = new MenuItem();
    cb(i);
    this.items.push(i);
    return this;
  }
  addSeparator(): this { this.items.push("separator"); return this; }
  showAtMouseEvent(ev: MouseEvent): this {
    this.at = { x: ev.clientX, y: ev.clientY };
    Menu.shown.push(this);
    return this;
  }
  showAtPosition(pos: { x: number; y: number }): this {
    this.at = pos;
    Menu.shown.push(this);
    return this;
  }
  hide(): void {}
  get entries(): MenuItem[] { return this.items.filter((i): i is MenuItem => i !== "separator"); }
  get titles(): string[] { return this.entries.map((i) => i.title); }
  find(title: string): MenuItem {
    const hit = this.entries.find((i) => i.title === title);
    if (!hit) throw new Error(`No menu item "${title}"; have: ${this.titles.join(" | ")}`);
    return hit;
  }
  /** Click an item (does nothing when disabled, like the real menu). */
  click(title: string): unknown {
    const i = this.find(title);
    return i.disabled ? undefined : i.callback?.();
  }
}

// ------------------------------------------------------------------ files
export class TAbstractFile {
  parent: TFolder | null = null;
  constructor(public path: string, public vault: any) {}
  get name(): string { return this.path.split("/").pop() ?? ""; }
}
export class TFile extends TAbstractFile {
  stat = { mtime: 0, ctime: 0, size: 0 };
  get basename(): string { return this.name.replace(/\.[^.]+$/, ""); }
  get extension(): string { const m = this.name.match(/\.([^.]+)$/); return m ? m[1] : ""; }
}
export class TFolder extends TAbstractFile {
  children: TAbstractFile[] = [];
  isRoot(): boolean { return this.path === ""; }
}

// ------------------------------------------------------------------ modals and plugin shells
export class Modal {
  contentEl: HTMLElement;
  titleEl: HTMLElement;
  opened = false;
  constructor(public app: any) {
    this.contentEl = document.createElement("div");
    this.titleEl = document.createElement("div");
  }
  open(): void { this.opened = true; (this as any).onOpen?.(); }
  close(): void { this.opened = false; (this as any).onClose?.(); }
}
export class SuggestModal extends Modal {
  inputEl = document.createElement("input");
  setPlaceholder(): void {}
}
export class FuzzySuggestModal extends SuggestModal {}
/** A Setting row built from real elements, so tests can find and drive its controls. */
export class Setting {
  settingEl: HTMLElement;
  nameEl: HTMLElement;
  descEl: HTMLElement;
  controlEl: HTMLElement;
  constructor(public containerEl: HTMLElement) {
    const doc = containerEl.ownerDocument ?? document;
    const mk = (parent: HTMLElement, cls: string) => {
      const d = doc.createElement("div");
      d.className = cls;
      parent.appendChild(d);
      return d;
    };
    this.settingEl = mk(containerEl, "setting-item");
    const info = mk(this.settingEl, "setting-item-info");
    this.nameEl = mk(info, "setting-item-name");
    this.descEl = mk(info, "setting-item-description");
    this.controlEl = mk(this.settingEl, "setting-item-control");
  }
  setName(n: string) { this.nameEl.textContent = n; return this; }
  setDesc(d: string) { this.descEl.textContent = d; return this; }
  setHeading() { this.settingEl.classList.add("setting-item-heading"); return this; }
  setClass(c: string) { this.settingEl.classList.add(c); return this; }
  private el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = ""): HTMLElementTagNameMap[K] {
    const e = (this.controlEl.ownerDocument ?? document).createElement(tag);
    e.className = cls;
    this.controlEl.appendChild(e);
    return e;
  }
  addToggle(cb: (t: any) => void) {
    const inp = this.el("input", "bookspaces-test-toggle");
    inp.type = "checkbox";
    const t: any = {
      toggleEl: inp,
      setValue: (v: boolean) => ((inp.checked = v), t),
      getValue: () => inp.checked,
      setDisabled: (d: boolean) => ((inp.disabled = d), t),
      setTooltip: () => t,
      onChange: (fn: (v: boolean) => unknown) => (inp.addEventListener("change", () => fn(inp.checked)), t),
    };
    cb(t);
    return this;
  }
  addText(cb: (t: any) => void) {
    const inp = this.el("input");
    inp.type = "text";
    const t: any = {
      inputEl: inp,
      setValue: (v: string) => ((inp.value = v), t),
      getValue: () => inp.value,
      setPlaceholder: (p: string) => (inp.setAttribute("placeholder", p), t),
      setDisabled: (d: boolean) => ((inp.disabled = d), t),
      onChange: (fn: (v: string) => unknown) => (inp.addEventListener("input", () => fn(inp.value)), t),
    };
    cb(t);
    return this;
  }
  /** A real <button> inside the setting's control, so tests can click it. */
  addButton(cb: (b: any) => void) {
    const btn = this.el("button");
    const b: any = {
      buttonEl: btn,
      setButtonText: (t: string) => ((btn.textContent = t), b),
      setCta: () => (btn.classList.add("mod-cta"), b),
      setWarning: () => (btn.classList.add("mod-warning"), b),
      setDisabled: (d: boolean) => ((btn.disabled = d), b),
      setTooltip: (t: string) => (btn.setAttribute("aria-label", t), b),
      onClick: (fn: () => void) => (btn.addEventListener("click", fn), b),
    };
    cb(b);
    return this;
  }
  /** A small icon button (`div.clickable-icon`), with `data-icon` and `aria-label` set. */
  addExtraButton(cb: (b: any) => void) {
    const el = this.el("div", "clickable-icon extra-setting-button");
    const b: any = {
      extraSettingsEl: el,
      setIcon: (i: string) => (el.setAttribute("data-icon", i), b),
      setTooltip: (t: string) => (el.setAttribute("aria-label", t), b),
      setDisabled: (d: boolean) => (el.classList.toggle("is-disabled", d), el.toggleAttribute("data-disabled", d), b),
      onClick: (fn: () => void) => (el.addEventListener("click", () => !el.hasAttribute("data-disabled") && fn()), b),
    };
    cb(b);
    return this;
  }
}

/** A plugin shell: `data` stands in for data.json. */
export class Plugin {
  data: unknown = null;
  tabs: any[] = [];
  constructor(public app: any = null, public manifest: any = {}) {}
  async loadData(): Promise<unknown> { return this.data === null ? null : JSON.parse(JSON.stringify(this.data)); }
  async saveData(d: unknown): Promise<void> { this.data = JSON.parse(JSON.stringify(d)); }
  addSettingTab(t: any): void { this.tabs.push(t); }
}

export class PluginSettingTab {
  containerEl: HTMLElement = document.createElement("div");
  constructor(public app: any, public plugin: any) {}
}

export class WorkspaceLeaf {
  view: any = null;
  constructor(public app: any) {}
}

export class Component {}
/** The children added to a view, kept off the view so shape guards see only real fields. */
export const childrenOf = new WeakMap<object, Component[]>();

/** Renders nothing real: the Markdown source goes in as text, and each call is recorded. */
export const MarkdownRenderer = {
  calls: [] as { md: string; sourcePath: string }[],
  async render(_app: any, md: string, el: HTMLElement, sourcePath: string, _owner: Component): Promise<void> {
    MarkdownRenderer.calls.push({ md, sourcePath });
    el.textContent = md;
  },
};

export class ItemView {
  app: any;
  contentEl: HTMLElement = document.createElement("div");
  containerEl: HTMLElement = document.createElement("div");
  private refs: { off(): void }[] = [];
  constructor(public leaf: WorkspaceLeaf) {
    this.app = leaf.app;
    this.containerEl.appendChild(this.contentEl);
  }
  /** Obsidian's standard pane menu items stand in as one item, so tests can check what comes after it. */
  onPaneMenu(menu: any, _source: string): void { menu.addItem((i: MenuItem) => i.setTitle("Standard pane item")); }
  addChild(c: Component): void { childrenOf.set(this, [...(childrenOf.get(this) ?? []), c]); }
  removeChild(c: Component): void { childrenOf.set(this, (childrenOf.get(this) ?? []).filter((x) => x !== c)); }
  registerEvent(ref: { off(): void }): void { this.refs.push(ref); }
  register(cb: () => void): void { this.refs.push({ off: cb }); }
  async close(): Promise<void> {
    await (this as any).onClose?.();
    this.refs.forEach((r) => r.off());
    this.refs = [];
  }
}

/** An editor that records what the glossary does to it. */
export class FakeEditor {
  selection: { from: any; to: any } | null = null;
  scrolled: { range: any; center: boolean } | null = null;
  focused = false;
  constructor(public text: string) {}
  getValue(): string { return this.text; }
  /** What `getSelection` returns; tests set it. */
  selected = "";
  getSelection(): string { return this.selected; }
  offsetToPos(o: number): { line: number; ch: number } {
    const before = this.text.slice(0, o).split("\n");
    return { line: before.length - 1, ch: before[before.length - 1].length };
  }
  setSelection(from: any, to: any): void { this.selection = { from, to }; }
  scrollIntoView(range: any, center = false): void { this.scrolled = { range, center }; }
  focus(): void { this.focused = true; }
}

/** A Markdown view on `file`; `mode` "source" is editing, "preview" is reading. */
export class MarkdownView {
  ephemeral: any[] = [];
  editor: FakeEditor;
  constructor(public file: TFile, public mode: "source" | "preview" = "source", text = "") {
    this.editor = new FakeEditor(text);
  }
  getMode(): string { return this.mode; }
  setEphemeralState(s: any): void { this.ephemeral.push(s); }
}
