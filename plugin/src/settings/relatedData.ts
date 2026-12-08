// The Related pages settings' part of data.json: loaded into the per-app holder, saved by the settings tab.

import { relatedFromData, relatedSettingsFor, type RelatedSettings } from "../core/relatedSettings";
import { dataFor, type DataHost } from "../storage/pluginData";

/** Read data.json into the holder. Missing or corrupt data gives the defaults; never throws. */
export async function loadRelatedSettings(host: DataHost): Promise<void> {
  relatedSettingsFor(host.app).set(relatedFromData(await dataFor(host).read()));
}

/** Update the holder (open blocks redraw) and write data.json, keeping every other key. */
export async function saveRelatedSettings(host: DataHost, settings: RelatedSettings): Promise<void> {
  const store = relatedSettingsFor(host.app);
  store.set(settings);
  await dataFor(host).write("related", store.get());
}
