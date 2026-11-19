// The one safe way to read and write the plugin's data.json. Every feature that keeps data there
// (glossary settings, reading progress) goes through this, so writes never race or clobber each other.

/** The part of an Obsidian `Plugin` this module uses. */
export interface DataHost {
  app: object;
  loadData(): Promise<unknown>;
  saveData(data: unknown): Promise<void>;
}

export type DataObject = Record<string, unknown>;

const isObj = (x: unknown): x is DataObject => typeof x === "object" && x !== null && !Array.isArray(x);

export class PluginData {
  private queue: Promise<void> = Promise.resolve();

  constructor(private host: DataHost) {}

  /** data.json as an object once earlier writes are done. Missing or corrupt data gives {}; never throws. */
  read(): Promise<DataObject> {
    return this.queue.then(() => this.load());
  }

  /**
   * Replace one top-level key and keep every other. Each write re-reads the file first
   * and runs after the previous write finished. Resolves (never rejects) when it is done.
   */
  write(key: string, value: unknown): Promise<void> {
    this.queue = this.queue.then(async () => {
      try {
        await this.host.saveData({ ...(await this.load()), [key]: value });
      } catch (e) {
        console.error("Bookspaces: could not save data.json", e);
      }
    });
    return this.queue;
  }

  private async load(): Promise<DataObject> {
    try {
      const raw = await this.host.loadData();
      return isObj(raw) ? raw : {};
    } catch {
      return {};
    }
  }
}

const stores = new WeakMap<object, PluginData>();

/** One PluginData per plugin instance. */
export function dataFor(host: DataHost): PluginData {
  let d = stores.get(host);
  if (!d) stores.set(host, (d = new PluginData(host)));
  return d;
}
