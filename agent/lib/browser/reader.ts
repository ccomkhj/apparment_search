// Reads pages in the person's own Chrome: the one the agent also drives, with their logins.
// Reading is code, not model work: numbers come from the page itself, and a night's scan costs
// nothing. It opens a tab, takes the text, closes the tab. It never clicks or types.
import type { Browser } from "playwright-core";
import type { Card } from "../listings";

export interface PageText {
  status: number;
  url: string;
  title: string;
  text: string;
}
export interface Reader {
  read(url: string): Promise<PageText>;
  cards(url: string, ad: RegExp): Promise<PageText & { cards: Card[] }>;
  close(): Promise<void>;
}

export const chromeUrl = () => process.env.APARTMENT_CHROME_URL || "http://127.0.0.1:9222";

export async function chromeRunning(): Promise<boolean> {
  try {
    return (await fetch(`${chromeUrl()}/json/version`, { signal: AbortSignal.timeout(1500) })).ok;
  } catch {
    return false;
  }
}

/** scripts/browser.mjs: keeps Chrome available and starts it again when somebody closed it. */
const bridge = (method: "GET" | "POST", ms: number) => {
  const { BROWSER_MCP_URL: url, BROWSER_MCP_TOKEN: token } = process.env;
  return fetch(new URL("/chrome", url || "http://127.0.0.1:8931/mcp"), { method, headers: token ? { Authorization: `Bearer ${token}` } : {}, signal: AbortSignal.timeout(ms) }).then((r) => r.ok, () => false);
};
export const browserAvailable = async () => (await chromeRunning()) || bridge("GET", 1500);

export class BrowserMissing extends Error {
  constructor() {
    super("The agent's Chrome is not running. Start everything with `npm start`, or only Chrome with `npm run browser`.");
  }
}

/** Runs in the page. An ad's card is the largest box around its link that contains no other ad. */
function collectCards({ source, flags }: { source: string; flags: string }): Card[] {
  const pattern = new RegExp(source, flags);
  const idOf = (a: Element) => (a as HTMLAnchorElement).href.match(pattern)?.[1];
  const links = [...document.querySelectorAll("a[href]")].filter((a) => idOf(a));
  const groups = new Map<string, Element[]>();
  for (const a of links) groups.set(idOf(a)!, [...(groups.get(idOf(a)!) ?? []), a]);
  const cards: Card[] = [];
  for (const [id, anchors] of groups) {
    let best: { text: string; box: Element } | undefined;
    for (const a of anchors) {
      let box: Element = a;
      while (box.parentElement && box.parentElement !== document.body) {
        const parent = box.parentElement;
        const others = [...parent.querySelectorAll("a[href]")].some((x) => idOf(x) && idOf(x) !== id);
        if (others || (parent as HTMLElement).innerText.length > 2500) break;
        box = parent;
      }
      const text = (box as HTMLElement).innerText.trim();
      if (!best || text.length > best.text.length) best = { text, box };
    }
    if (!best) continue;
    const heading = best.box.querySelector("h1,h2,h3,h4") as HTMLElement | null;
    const named = [heading?.innerText ?? "", ...anchors.map((a) => (a as HTMLElement).innerText), ...anchors.map((a) => a.getAttribute("title") ?? a.getAttribute("aria-label") ?? "")];
    const title = named.map((t) => t.trim().split("\n")[0]).filter((t) => t.length > 5).sort((a, b) => (heading ? 0 : b.length - a.length))[0] ?? "";
    cards.push({ url: (anchors[0] as HTMLAnchorElement).href, title, text: best.text });
  }
  return cards;
}

export async function connectReader(): Promise<Reader> {
  if (!(await chromeRunning()) && !((await bridge("POST", 25_000)) && (await chromeRunning()))) throw new BrowserMissing();
  const { chromium } = await import("playwright-core");
  const browser: Browser = await chromium.connectOverCDP(chromeUrl());
  const context = browser.contexts()[0] ?? (await browser.newContext());
  const visit = async <T>(url: string, fn: (page: import("playwright-core").Page) => Promise<T>): Promise<PageText & T> => {
    const page = await context.newPage();
    try {
      const response = await page.goto(url, { waitUntil: "domcontentloaded", timeout: 30_000 });
      await page.waitForLoadState("load", { timeout: 6000 }).catch(() => {});
      await page.waitForTimeout(1200);
      const extra = await fn(page);
      return { status: response?.status() ?? 0, url: page.url(), title: await page.title(), text: await page.evaluate(() => document.body.innerText), ...extra };
    } finally {
      await page.close().catch(() => {});
    }
  };
  return {
    read: (url) => visit(url, async () => ({})),
    cards: (url, ad) => visit(url, async (page) => ({ cards: await page.evaluate(collectCards, { source: ad.source, flags: ad.flags }) })),
    // Over CDP this only disconnects; the person's Chrome stays open.
    close: () => browser.close(),
  };
}

/** A login wall, CAPTCHA or bot check instead of the page. Nobody here tries to get around one. */
export function wall(page: PageText, foundSomething: boolean): string | undefined {
  if ([401, 403, 429].includes(page.status)) return `the site answered ${page.status} (bot check or block)`;
  if (page.status >= 500) return `the site answered ${page.status}`;
  if (foundSomething) return undefined;
  const check = page.text.slice(0, 4000).match(/captcha|kein roboter|not a robot|sicherheitsabfrage|zugriff verweigert|access denied|ungewöhnliche(?:r|n)? (?:aktivität|datenverkehr)|unusual traffic|verify you are human/i);
  if (check) return `the site shows a bot check ("${check[0]}")`;
  if (/\/(?:login|signin|anmelden|m-einloggen)/i.test(page.url)) return "the site wants a login";
  return undefined;
}
