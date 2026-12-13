// The Relations settings' part of data.json (key `relations`): loaded into the per-app holder, saved by the settings tab.

import { relationSettingsFor, relationSettingsFromData, type RelationSettings } from "../core/relationSettings";
import { dataFor, type DataHost } from "../storage/pluginData";

/** Read data.json into the holder. Missing or corrupt data gives the defaults; never throws. */
export async function loadRelationSettings(host: DataHost): Promise<void> {
  relationSettingsFor(host.app).set(relationSettingsFromData(await dataFor(host).read()));
}

/** Update the holder (the Relations model rescans) and write data.json, keeping every other key. */
export async function saveRelationSettings(host: DataHost, settings: RelationSettings): Promise<void> {
  const store = relationSettingsFor(host.app);
  store.set(settings);
  await dataFor(host).write("relations", store.get());
}
