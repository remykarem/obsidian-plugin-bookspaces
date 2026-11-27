// The term marks' part of data.json: loaded into the per-app holder, saved by the settings tab.

import { dataFor, type DataHost } from "../storage/pluginData";
import { termMarksFor, termMarksFromData, type TermMarksSettings } from "./termMarksSettings";

/** Read data.json into the holder. Missing or corrupt data gives the defaults; never throws. */
export async function loadTermMarks(host: DataHost): Promise<void> {
  termMarksFor(host.app).set(termMarksFromData(await dataFor(host).read()));
}

/** Update the holder (open pages refresh) and write data.json, keeping every other key. */
export async function saveTermMarks(host: DataHost, settings: TermMarksSettings): Promise<void> {
  termMarksFor(host.app).set(settings);
  await dataFor(host).write("termMarks", termMarksFor(host.app).get());
}
