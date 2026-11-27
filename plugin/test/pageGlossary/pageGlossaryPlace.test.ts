// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { makeVault } from "../helpers/fixtures";
import { resetWorld, settle } from "../helpers/panel";
import { VIEW_TYPE_PAGE_GLOSSARY } from "../../src/pageGlossary/pageGlossaryOpen";
import { placePageGlossary, showPageGlossary, resetRepair } from "../../src/pageGlossary/pageGlossaryPlace";
import { LS_DISMISSED, UNLOAD_GRACE_MS, markUnloading, noteClosed } from "../../src/pageGlossary/pageGlossaryDismiss";
import { PageGlossaryView } from "../../src/pageGlossary/pageGlossaryView";

beforeEach(() => {
  resetWorld();
  resetRepair();
});

function setup() {
  const app = makeVault();
  return { app, plugin: { app, registerEvent: () => {}, register: () => {} } as never };
}
const placed = (app: ReturnType<typeof setup>["app"]) => app.workspace.viewStates.filter((s) => s.type === VIEW_TYPE_PAGE_GLOSSARY);

describe("keeping the tab", () => {
  it("creates an inactive leaf in the right sidebar when missing, without reveal or focus", async () => {
    const { app, plugin } = setup();
    placePageGlossary(plugin);
    await settle();
    expect(app.workspace.rightLeaves).toHaveLength(1);
    expect(placed(app)).toEqual([{ type: VIEW_TYPE_PAGE_GLOSSARY, active: false }]);
    expect(app.workspace.revealed).toEqual([]);
    expect(app.workspace.activated).toEqual([]);
  });

  it("puts it back on every layout-ready, not only the first", async () => {
    for (let i = 0; i < 2; i++) {
      const { app, plugin } = setup();
      placePageGlossary(plugin);
      await settle();
      expect(placed(app)).toHaveLength(1);
    }
  });

  it("loads the new leaf if Obsidian made it a deferred view", async () => {
    const { app, plugin } = setup();
    const loadIfDeferred = vi.fn(async () => {});
    app.workspace.getRightLeaf = () => ({ setViewState: async () => {}, loadIfDeferred }) as never;
    placePageGlossary(plugin);
    await settle();
    expect(loadIfDeferred).toHaveBeenCalledTimes(1);
  });

  it("loads a restored deferred leaf, and creates no second one", async () => {
    const { app, plugin } = setup();
    const loadIfDeferred = vi.fn(async () => {});
    app.workspace.leaves.set(VIEW_TYPE_PAGE_GLOSSARY, [{ view: {}, loadIfDeferred }]);
    placePageGlossary(plugin);
    await settle();
    expect(loadIfDeferred).toHaveBeenCalledTimes(1);
    expect(placed(app)).toEqual([]);
    expect(app.workspace.rightLeaves).toHaveLength(0);
  });

  it("waits for the layout to be ready", async () => {
    const { app, plugin } = setup();
    app.workspace.layoutReady = false;
    placePageGlossary(plugin);
    await settle();
    expect(placed(app)).toEqual([]);
    app.workspace.fireLayoutReady();
    await settle();
    expect(placed(app)).toHaveLength(1);
  });

  it("does not place it when the user dismissed it", async () => {
    const { app, plugin } = setup();
    app.saveLocalStorage(LS_DISMISSED, "1");
    placePageGlossary(plugin);
    await settle();
    expect(placed(app)).toEqual([]);
  });

  it("a tab that exists again clears the dismissal", async () => {
    const { app, plugin } = setup();
    app.saveLocalStorage(LS_DISMISSED, "1");
    app.workspace.leaves.set(VIEW_TYPE_PAGE_GLOSSARY, [{ view: {} }]);
    placePageGlossary(plugin);
    await settle();
    expect(app.loadLocalStorage(LS_DISMISSED)).toBeNull();
  });

  it("without a right leaf it creates nothing and retries on the next layout-ready", async () => {
    const { app, plugin } = setup();
    const real = app.workspace.getRightLeaf.bind(app.workspace);
    app.workspace.getRightLeaf = () => null as never;
    placePageGlossary(plugin);
    await settle();
    expect(placed(app)).toEqual([]);
    app.workspace.getRightLeaf = real;
    placePageGlossary(plugin);
    await settle();
    expect(placed(app)).toHaveLength(1);
  });

  it("ignores the old per-device placed flag and a synced data.json flag, and writes no data.json", async () => {
    const { app, plugin } = setup();
    app.saveLocalStorage("bookspaces-page-glossary-placed", true);
    const loadData = vi.fn(async () => ({ pageGlossaryPlaced: true, other: 1 }));
    const saveData = vi.fn(async () => {});
    Object.assign(plugin, { loadData, saveData });
    placePageGlossary(plugin);
    await settle();
    expect(placed(app)).toHaveLength(1);
    expect(loadData).not.toHaveBeenCalled();
    expect(saveData).not.toHaveBeenCalled();
  });

  it("a failure is logged, not thrown", async () => {
    const { app, plugin } = setup();
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    app.workspace.getRightLeaf = () => ({ setViewState: async () => { throw new Error("x"); } }) as never;
    placePageGlossary(plugin);
    await settle();
    expect(err).toHaveBeenCalled();
    err.mockRestore();
  });
});

describe("dismissal", () => {
  beforeEach(() => markUnloading(false));

  it("a close by the user sets it, after the grace", async () => {
    const { app } = setup();
    noteClosed(app as never);
    expect(app.loadLocalStorage(LS_DISMISSED)).toBeNull();
    await settle(UNLOAD_GRACE_MS + 1);
    expect(app.loadLocalStorage(LS_DISMISSED)).toBe("1");
  });

  it("the view's onClose reports the close", async () => {
    const { app } = setup();
    const view = new PageGlossaryView({ app } as never);
    (view as { app: unknown }).app = app;
    await view.onClose();
    await settle(UNLOAD_GRACE_MS + 1);
    expect(app.loadLocalStorage(LS_DISMISSED)).toBe("1");
  });

  it("a close after the unload mark does not set it", async () => {
    const { app } = setup();
    markUnloading();
    noteClosed(app as never);
    await settle(UNLOAD_GRACE_MS + 1);
    expect(app.loadLocalStorage(LS_DISMISSED)).toBeNull();
  });

  it("a close that runs before the unload mark (Obsidian detaches first) does not set it either", async () => {
    const { app } = setup();
    noteClosed(app as never);
    markUnloading(); // plugin.onunload / register callback runs a moment later
    await settle(UNLOAD_GRACE_MS + 1);
    expect(app.loadLocalStorage(LS_DISMISSED)).toBeNull();
  });

  it("the plugin's register callback and the quit event mark unloading", async () => {
    const { app } = setup();
    const cleanups: (() => void)[] = [];
    const plugin = { app, registerEvent: () => {}, register: (f: () => void) => cleanups.push(f) } as never;
    placePageGlossary(plugin);
    expect(cleanups.length).toBeGreaterThan(0);
    cleanups[0]();
    noteClosed(app as never);
    await settle(UNLOAD_GRACE_MS + 1);
    expect(app.loadLocalStorage(LS_DISMISSED)).toBeNull();
  });

  it("a close while the layout is not ready is ignored", async () => {
    const { app } = setup();
    app.workspace.layoutReady = false;
    noteClosed(app as never);
    await settle(UNLOAD_GRACE_MS + 1);
    expect(app.loadLocalStorage(LS_DISMISSED)).toBeNull();
  });
});

describe("the settings button", () => {
  it("clears the dismissal, creates the tab and reveals it", async () => {
    const { app } = setup();
    app.saveLocalStorage(LS_DISMISSED, "1");
    await showPageGlossary(app as never);
    expect(app.loadLocalStorage(LS_DISMISSED)).toBeNull();
    expect(placed(app)).toHaveLength(1);
  });

  it("reveals an existing tab without creating another", async () => {
    const { app } = setup();
    const leaf = { view: {} };
    app.workspace.leaves.set(VIEW_TYPE_PAGE_GLOSSARY, [leaf]);
    await showPageGlossary(app as never);
    expect(app.workspace.revealed).toEqual([leaf]);
    expect(app.workspace.rightLeaves).toHaveLength(0);
  });
});

describe("a tab Obsidian built but never attached", () => {
  const shell = (): any => ({ containerEl: document.createElement("div"), view: { containerEl: document.createElement("div") }, detach: vi.fn(), setViewState: async () => {} });

  it("is detached and recreated once, with a warning", async () => {
    const { app, plugin } = setup();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const bad = shell();
    app.workspace.getRightLeaf = () => bad;
    placePageGlossary(plugin);
    await settle();
    expect(warn).toHaveBeenCalledWith("Bookspaces: Page glossary tab did not attach", bad);
    expect(bad.detach).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });

  it("an existing shell leaf is repaired once per session, not in a loop", async () => {
    const { app, plugin } = setup();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const bad = shell();
    app.workspace.leaves.set(VIEW_TYPE_PAGE_GLOSSARY, [bad]);
    placePageGlossary(plugin);
    await settle();
    await settle();
    expect(bad.detach).toHaveBeenCalledTimes(1);
    expect(placed(app)).toEqual([{ type: VIEW_TYPE_PAGE_GLOSSARY, active: true }]);
    warn.mockRestore();
  });
});
