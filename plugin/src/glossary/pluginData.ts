// The glossary's part of data.json: loaded into the per-app settings holder, saved when the settings tab changes it.

import { dataFor, type DataHost } from "../storage/pluginData";
import { glossaryFromData, type GlossarySettings } from "./glossaryPatterns";
import { settingsFor } from "./glossarySettings";

export type { DataHost };

/** Read data.json into the settings holder. Missing or corrupt data gives the defaults; never throws. */
export async function loadPluginData(host: DataHost): Promise<void> {
  settingsFor(host.app).set(glossaryFromData(await dataFor(host).read()));
}

/** Update the holder (views refresh) and write data.json, keeping any other keys it holds. */
export async function saveGlossarySettings(host: DataHost, glossary: GlossarySettings): Promise<void> {
  settingsFor(host.app).set(glossary);
  await dataFor(host).write("glossary", settingsFor(host.app).get());
}
