// Mount the real BookspaceView on a fake app, and small DOM drivers.
import { vi } from "vitest";
import type { WorkspaceLeaf } from "obsidian";
import { saveLastRoot, saveLevel, type Level } from "../../src/vault/deviceState";
import { BookspaceView } from "../../src/panel/view";
import { Menu, Notice, WorkspaceLeaf as FakeLeaf, setPlatform } from "./obsidian";
import type { FakeApp } from "./fakeApp";

/** Let debounced refreshes and pending promises run (fake timers must be on). */
export const settle = (ms = 200) => vi.advanceTimersByTimeAsync(ms);

/** Common per-test setup: fake timers, desktop, no recorded menus or notices. */
let epoch = 1_700_000_000_000;
export function resetWorld(): void {
  vi.useFakeTimers();
  // Gesture code keeps module-level timestamps; give every test a clock far from the last one.
  vi.setSystemTime((epoch += 3_600_000));
  setPlatform("desktop");
  Menu.reset();
  Notice.messages = [];
  document.body.innerHTML = "";
}

export interface Panel {
  view: BookspaceView;
  app: FakeApp;
  el: HTMLElement;
}

export interface MountOpts {
  /** Device state to start from (as if left there last time). */
  root?: string;
  level?: Level;
}

export async function mount(app: FakeApp, o: MountOpts = {}): Promise<Panel> {
  if (o.root !== undefined) saveLastRoot(app, o.root);
  if (o.level) saveLevel(app, o.level);
  const view = new BookspaceView(new FakeLeaf(app) as unknown as WorkspaceLeaf);
  document.body.appendChild(view.contentEl);
  await view.onOpen();
  await settle();
  return { view, app, el: view.contentEl };
}

const all = (el: HTMLElement, sel: string) => Array.from(el.querySelectorAll<HTMLElement>(sel));
export const q = (el: HTMLElement, sel: string) => el.querySelector<HTMLElement>(sel);

export const title = (p: Panel) => q(p.el, ".bookspaces-title")!.textContent;
export const bodyEl = (p: Panel) => q(p.el, ".bookspaces-body")!;
export const filterInput = (p: Panel) => q(p.el, ".bookspaces-filter") as HTMLInputElement;
export const isHidden = (e: HTMLElement | null) => !!e?.classList.contains("is-hidden");

/** Text of each row in the Book list: entries, parts, and separators (as "---"). */
export function rowTexts(p: Panel): string[] {
  return all(bodyEl(p), ".bookspaces-list > div").map((r) =>
    r.classList.contains("bookspaces-sep") ? "---" : (r.querySelector(".bookspaces-entry-title, .bookspaces-part-title")?.textContent ?? ""),
  );
}

export const rows = (p: Panel) => all(bodyEl(p), ".bookspaces-list > div");

const titleOf = (r: HTMLElement) => r.querySelector(".bookspaces-entry-title, .bookspaces-part-title")?.textContent;

/** The entry or part row with this title (in the list or the Unsorted group). */
export function row(p: Panel, text: string): HTMLElement {
  const hit = all(bodyEl(p), ".bookspaces-entry, .bookspaces-part").find(
    (r) => titleOf(r) === text,
  ) ?? all(bodyEl(p), ".bookspaces-entry.is-glossary-row").find((r) => titleOf(r)?.startsWith(`${text} (`)); // generated rows carry a count
  if (!hit) throw new Error(`No row "${text}"`);
  return hit;
}

export const separators = (p: Panel) => all(bodyEl(p), ".bookspaces-list > .bookspaces-sep");
export const libraryRows = (p: Panel) => all(bodyEl(p), ".bookspaces-book");
export const bookTitles = (p: Panel) => libraryRows(p).map((r) => q(r, ".bookspaces-book-title")!.textContent);

export const lastMenu = () => Menu.last!;

/** Close the view (as the workspace does when the leaf goes away): its event handlers are removed. */
export const closePanel = (p: Panel) => (p.view as unknown as { close(): Promise<void> }).close();
