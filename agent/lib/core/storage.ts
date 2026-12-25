// The workspace is a private folder of text files next to the code (never committed).
// Local on purpose: the agent works in the person's own Chrome, on the person's own machine.
import { appendFile, mkdir, open, readFile, readdir, rename, stat, unlink, writeFile } from "node:fs/promises";
import path from "node:path";

export interface Storage {
  /** Absolute path of a file, for uploads. */
  path(file: string): string;
  read(file: string): Promise<string | null>;
  write(file: string, content: string | Uint8Array): Promise<void>;
  append(file: string, content: string): Promise<void>;
  remove(file: string): Promise<void>;
  list(prefix: string): Promise<string[]>;
  /** Run fn while nobody else (dashboard, agent, second run) can change the workspace. */
  exclusive<T>(fn: () => Promise<T>): Promise<T>;
}

const missing = (error: unknown) => (error as NodeJS.ErrnoException).code === "ENOENT";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const LOCK_STALE_MS = 30_000;
const LOCK_WAIT_MS = 20_000;

export class FsStorage implements Storage {
  constructor(readonly root: string) {}

  path(file: string) {
    const root = path.resolve(this.root);
    const full = path.resolve(root, file);
    if (full !== root && !full.startsWith(root + path.sep)) throw new Error(`Path escapes the workspace: ${file}`);
    return full;
  }
  async read(file: string) {
    try {
      return await readFile(this.path(file), "utf8");
    } catch (error) {
      if (missing(error)) return null;
      throw error;
    }
  }
  /** Written to a temporary file first, so a crash never leaves half a history behind. */
  async write(file: string, content: string | Uint8Array) {
    const full = this.path(file);
    await mkdir(path.dirname(full), { recursive: true, mode: 0o700 });
    const tmp = `${full}.${process.pid}.${Math.random().toString(36).slice(2)}.tmp`;
    await writeFile(tmp, content, { mode: 0o600 });
    await rename(tmp, full);
  }
  async append(file: string, content: string) {
    await mkdir(path.dirname(this.path(file)), { recursive: true, mode: 0o700 });
    await appendFile(this.path(file), content, { encoding: "utf8", mode: 0o600 });
  }
  async remove(file: string) {
    await unlink(this.path(file)).catch((error) => {
      if (!missing(error)) throw error;
    });
  }
  async list(prefix: string) {
    try {
      const names = await readdir(this.path(prefix), { withFileTypes: true });
      return names.filter((e) => e.isFile() && !e.name.endsWith(".tmp")).map((e) => `${prefix.replace(/\/$/, "")}/${e.name}`).sort();
    } catch (error) {
      if (missing(error)) return [];
      throw error;
    }
  }

  async exclusive<T>(fn: () => Promise<T>): Promise<T> {
    const lock = this.path("data/.lock");
    await mkdir(path.dirname(lock), { recursive: true, mode: 0o700 });
    const token = `${process.pid}-${Math.random().toString(36).slice(2)}`;
    const deadline = Date.now() + LOCK_WAIT_MS;
    for (;;) {
      try {
        const handle = await open(lock, "wx", 0o600);
        await handle.writeFile(token);
        await handle.close();
        break;
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
        // Whoever held it crashed: every holder finishes within seconds.
        const age = await stat(lock).then((s) => Date.now() - s.mtimeMs, () => 0);
        if (age > LOCK_STALE_MS) await unlink(lock).catch(() => {});
        else if (Date.now() > deadline) throw new Error("The workspace is busy. Try again in a moment.");
        else await sleep(25 + Math.random() * 50);
      }
    }
    try {
      return await fn();
    } finally {
      if ((await readFile(lock, "utf8").catch(() => "")) === token) await unlink(lock).catch(() => {});
    }
  }
}

export const workspaceDir = () => path.resolve(process.env.APARTMENT_HOME || path.join(process.cwd(), "workspace"));
export const getStorage = (): Storage => new FsStorage(workspaceDir());
