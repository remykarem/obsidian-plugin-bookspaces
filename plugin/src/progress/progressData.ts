// The progress part of data.json: load it into the store, and write the store's changes back.

import { dataFor, type DataHost } from "../storage/pluginData";
import { progressFor } from "./progressStore";

export const PROGRESS_KEY = "progress";

/** Read data.json into the store and start saving its changes there. Never throws. */
export async function loadProgress(host: DataHost): Promise<void> {
  const store = progressFor(host.app);
  store.bind((data) => dataFor(host).write(PROGRESS_KEY, data));
  store.replaceFromData((await dataFor(host).read())[PROGRESS_KEY]);
}
