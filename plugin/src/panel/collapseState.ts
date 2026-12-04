import { loadToggleState, saveLastRoot, saveToggleState, type CollapseMode, type DeviceStorage } from "../vault/deviceState";
import { moveFlip } from "../edits/renameKeys";
import type { Selection } from "./selection";

/** The book on show and its per-device collapse state, saved as it changes. */
export class BookState {
  root: string | null = null;
  mode: CollapseMode = "expanded";
  toggled = new Set<string>();
  /** The Part, separator or stub the user tapped (in memory only; null: the open page is the current row). */
  selected: Selection | null = null;

  constructor(private store: DeviceStorage) {}

  /** Switch to a book: remember it and load its saved mode and flipped nodes. */
  select(root: string): void {
    this.root = root;
    this.selected = null;
    saveLastRoot(this.store, root);
    const state = loadToggleState(this.store, root);
    this.toggled = state.toggled;
    this.mode = state.mode;
  }

  save(): void {
    if (this.root !== null) saveToggleState(this.store, this.root, { mode: this.mode, toggled: this.toggled });
  }

  /** Expand or collapse everything, dropping hand flips. */
  setAll(target: CollapseMode): void {
    this.mode = target;
    this.toggled = new Set();
    this.save();
  }

  /** A part was renamed: its flip moves to the new key. */
  renameKey(from: string, to: string): void {
    this.toggled = moveFlip(this.toggled, from, to);
    this.save();
  }

  flip(key: string): void {
    if (this.toggled.has(key)) this.toggled.delete(key);
    else this.toggled.add(key);
    this.save();
  }
}
