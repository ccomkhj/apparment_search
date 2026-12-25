// Small text and date helpers.
import { createHash } from "node:crypto";

const TRACKING = /^(utm_|ref|referrer|source|src|track|trk|gclid|fbclid)/i;

/** Drop fragments and tracking parameters so one ad has one URL. */
export function canonicalUrl(url?: string | null): string {
  if (!url) return "";
  let parsed: URL;
  try {
    parsed = new URL(url.trim());
  } catch {
    return "";
  }
  if (!/^https?:$/.test(parsed.protocol)) return "";
  const query = new URLSearchParams();
  for (const [k, v] of parsed.searchParams) if (v && !TRACKING.test(k)) query.append(k, v);
  const qs = query.toString();
  return `${parsed.protocol}//${parsed.host.toLowerCase()}${parsed.pathname.replace(/\/+$/, "") || "/"}${qs ? `?${qs}` : ""}`;
}

export const hostOf = (url?: string | null): string => {
  try {
    return new URL(url ?? "").hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return "";
  }
};

const UMLAUTS: Record<string, string> = { ä: "ae", ö: "oe", ü: "ue", ß: "ss" };

/** Lowercase, umlauts spelled out, everything else that is not a letter or digit becomes a space. */
export const norm = (text?: string | null) =>
  (text ?? "").toLowerCase().replace(/[äöüß]/g, (c) => UMLAUTS[c]).replace(/[^a-z0-9]+/g, " ").trim();

/** Whole-word containment on normalised text: "Altona" is in "22765 Hamburg Altona-Nord". */
export const mentions = (haystack: string | undefined, needle: string) => {
  const n = norm(needle);
  return Boolean(n) && ` ${norm(haystack)} `.includes(` ${n} `);
};

export const shortHash = (text: string, n = 10) => createHash("sha1").update(text).digest("hex").slice(0, n);
export const squash = (text: string) => text.replace(/\s+/g, " ").trim();
export const nowIso = () => new Date().toISOString().replace(/\.\d+Z$/, "Z");

export const timezone = () => process.env.APARTMENT_TIMEZONE || "Europe/Berlin";

/** The local calendar day. APARTMENT_TODAY pins it (tests). */
export const today = (): string => process.env.APARTMENT_TODAY || new Intl.DateTimeFormat("en-CA", { timeZone: timezone() }).format(new Date());

export const daysBetween = (a: string, b: string) => Math.round((Date.parse(b.slice(0, 10)) - Date.parse(a.slice(0, 10))) / 86400000);
export const euro = (n?: number | null) => (n == null ? "?" : `€${Math.round(n).toLocaleString("en-US")}`);
