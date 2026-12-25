// The opened workspace every module works on, and the only two ways to open it:
//   view(fn)    read, no lock
//   change(fn)  load, change and save while nobody else can
import YAML from "yaml";
import { FILES, type Filters, type Policy, type Renter, type Settings, type SettingsName } from "./settings";
import { getStorage, type Storage } from "./storage";
import { Store } from "./store";

/** A rule said no. The message is written for the agent (and the person) to act on. */
export class RuleError extends Error {}

export interface Context {
  storage: Storage;
  store: Store;
  filters: Filters;
  policy: Policy;
  renter: Renter;
  sites: Settings<"sites">["sites"];
  documents: Settings<"documents">["documents"];
  answers: Settings<"answers">["answers"];
  messages: Record<string, string>;
}

export async function readSettings<N extends SettingsName>(storage: Storage, name: N): Promise<Settings<N>> {
  const { path, schema } = FILES[name];
  const parsed = schema.safeParse(YAML.parse((await storage.read(path)) ?? "") ?? {});
  if (!parsed.success) throw new RuleError(`${path} is not valid: ${parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}`);
  return parsed.data as Settings<N>;
}

export async function writeSettings<N extends SettingsName>(storage: Storage, name: N, data: unknown): Promise<Settings<N>> {
  const { path, schema } = FILES[name];
  const parsed = schema.safeParse(data);
  if (!parsed.success) throw new RuleError(`Not saved, ${path} would be invalid: ${parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}`);
  await storage.write(path, YAML.stringify(parsed.data, { lineWidth: 100 }));
  return parsed.data as Settings<N>;
}

export const exists = async (storage: Storage = getStorage()) => (await storage.read(FILES.filters.path)) !== null;

export async function openContext(storage: Storage = getStorage()): Promise<Context> {
  if (!(await exists(storage))) throw new RuleError("No workspace yet. Say \"Set me up\" to the agent, or open the dashboard.");
  const files = (await storage.list("messages")).filter((f) => f.endsWith(".md"));
  const [store, filters, policy, renter, sites, documents, answers, texts] = await Promise.all([
    new Store(storage).load(),
    readSettings(storage, "filters"),
    readSettings(storage, "policy"),
    readSettings(storage, "renter"),
    readSettings(storage, "sites"),
    readSettings(storage, "documents"),
    readSettings(storage, "answers"),
    Promise.all(files.map((f) => storage.read(f))),
  ]);
  return {
    storage, store, filters, policy, renter,
    sites: sites.sites,
    documents: documents.documents,
    answers: answers.answers,
    messages: Object.fromEntries(files.map((f, i) => [f.replace(/^messages\/|\.md$/g, ""), (texts[i] ?? "").trim()])),
  };
}

export const view = async <T>(fn: (ctx: Context) => T | Promise<T>, storage: Storage = getStorage()): Promise<T> => fn(await openContext(storage));

export const change = <T>(fn: (ctx: Context) => T | Promise<T>, storage: Storage = getStorage()): Promise<T> =>
  storage.exclusive(async () => {
    const ctx = await openContext(storage);
    const answers = JSON.stringify(ctx.answers);
    const result = await fn(ctx);
    if (JSON.stringify(ctx.answers) !== answers) await writeSettings(storage, "answers", { answers: ctx.answers });
    await ctx.store.save();
    return result;
  });
