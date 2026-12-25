// First start: a complete workspace with empty answers. Nobody has to copy or edit a file.
import { FILES, type SettingsName } from "./settings";
import { getStorage, type Storage } from "./storage";
import { writeSettings } from "./context";
import { KNOWN } from "../sites/catalog";
import { STARTER_MESSAGE } from "../messages";

export async function initWorkspace(storage: Storage = getStorage()): Promise<string[]> {
  return storage.exclusive(async () => {
    const created: string[] = [];
    const start: Partial<Record<SettingsName, unknown>> = {
      // Sites whose search needs an address from the person start switched off.
      sites: { sites: Object.fromEntries(KNOWN.map((s) => [s.key, { search: Boolean(s.build), apply: true, urls: [] }])) },
    };
    for (const name of Object.keys(FILES) as SettingsName[]) {
      if ((await storage.read(FILES[name].path)) !== null) continue;
      await writeSettings(storage, name, start[name] ?? {});
      created.push(FILES[name].path);
    }
    if ((await storage.read("messages/default.md")) === null) {
      await storage.write("messages/default.md", STARTER_MESSAGE);
      created.push("messages/default.md");
    }
    return created;
  });
}
