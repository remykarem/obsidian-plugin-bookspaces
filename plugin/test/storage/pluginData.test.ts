import { describe, expect, it } from "vitest";
import { dataFor, PluginData, type DataHost } from "../../src/storage/pluginData";

/** A host whose loads and saves take turns to finish, to expose races. */
function slowHost(initial: unknown): DataHost & { data: unknown; log: string[] } {
  const h = {
    app: {},
    data: initial,
    log: [] as string[],
    async loadData() {
      await new Promise((r) => setTimeout(r, 5));
      return h.data === null ? null : JSON.parse(JSON.stringify(h.data));
    },
    async saveData(d: unknown) {
      h.log.push("start");
      await new Promise((r) => setTimeout(r, 10));
      h.data = JSON.parse(JSON.stringify(d));
      h.log.push("end");
    },
  };
  return h;
}

describe("PluginData", () => {
  it("keeps other keys when writing one", async () => {
    const h = slowHost({ glossary: { a: 1 }, extra: true });
    await new PluginData(h).write("progress", { B: ["x"] });
    expect(h.data).toEqual({ glossary: { a: 1 }, extra: true, progress: { B: ["x"] } });
  });
  it("serializes concurrent writes, so none is lost", async () => {
    const h = slowHost({});
    const d = new PluginData(h);
    await Promise.all([d.write("glossary", 1), d.write("progress", 2), d.write("other", 3)]);
    expect(h.data).toEqual({ glossary: 1, progress: 2, other: 3 });
    expect(h.log).toEqual(["start", "end", "start", "end", "start", "end"]);
  });
  it("starts from {} when the file is missing, corrupt, or unreadable", async () => {
    for (const bad of [null, "text", [1]]) {
      const h = slowHost(bad);
      await new PluginData(h).write("k", 1);
      expect(h.data).toEqual({ k: 1 });
    }
    const broken: DataHost = { app: {}, loadData: async () => Promise.reject(new Error("x")), saveData: async () => {} };
    expect(await new PluginData(broken).read()).toEqual({});
  });
  it("read waits for pending writes", async () => {
    const h = slowHost({});
    const d = new PluginData(h);
    void d.write("k", 1);
    expect(await d.read()).toEqual({ k: 1 });
  });
  it("a failing save does not stop later writes", async () => {
    let fail = true;
    const store: Record<string, unknown> = {};
    const host: DataHost = {
      app: {},
      loadData: async () => ({ ...store }),
      saveData: async (d) => {
        if (fail) throw new Error("disk");
        Object.assign(store, d);
      },
    };
    const d = new PluginData(host);
    const quiet = console.error;
    console.error = () => {};
    await d.write("a", 1);
    console.error = quiet;
    fail = false;
    await d.write("b", 2);
    expect(store).toEqual({ b: 2 });
  });
  it("dataFor gives one instance per host", () => {
    const h = slowHost({});
    expect(dataFor(h)).toBe(dataFor(h));
  });
});
