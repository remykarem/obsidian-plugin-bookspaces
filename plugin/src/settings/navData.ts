// The navigation settings' part of data.json: loaded into the per-app holder, saved by the settings tab.

import { navFromData, navSettingsFor, type NavSettings } from "../core/navSettings";
import { dataFor, type DataHost } from "../storage/pluginData";

/** Read data.json into the holder. Missing or corrupt data gives the defaults; never throws. */
export async function loadNavSettings(host: DataHost): Promise<void> {
  navSettingsFor(host.app).set(navFromData(await dataFor(host).read()));
}

/** Update the holder (the Library redraws) and write data.json, keeping every other key. */
export async function saveNavSettings(host: DataHost, settings: NavSettings): Promise<void> {
  navSettingsFor(host.app).set(settings);
  await dataFor(host).write("nav", navSettingsFor(host.app).get());
}
