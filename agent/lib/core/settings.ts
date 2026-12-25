// Everything the person decides, as validated settings files. The dashboard forms, the interview
// and the tests all write through these schemas, so a typo cannot silently widen a filter.
import { z } from "zod";

const amount = z.number().nonnegative().nullable().default(null);
const range = z.object({ min: amount, max: amount }).prefault({}).refine((r) => r.min == null || r.max == null || r.min <= r.max, "min is larger than max");
const names = z.array(z.string().trim().min(1)).default([]);
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "use YYYY-MM-DD").nullable().default(null);

export const FEATURES = {
  balcony: "Balcony or terrace",
  kitchen: "Fitted kitchen",
  elevator: "Elevator",
  cellar: "Cellar",
  bathtub: "Bathtub",
  parking: "Parking",
  garden: "Garden",
  barrier_free: "Step-free",
  pets: "Pets allowed",
  not_ground_floor: "Not on the ground floor",
} as const;
export type Feature = keyof typeof FEATURES;

export const filtersSchema = z.object({
  kinds: z.array(z.enum(["apartment", "room", "house"])).min(1).default(["apartment"]),
  cities: z.array(z.object({ name: z.string().trim().min(1), radius_km: z.number().min(0).max(100).default(0) })).default([]),
  // include: only these. prefer: ranked first. exclude: never.
  districts: z.object({ include: names, prefer: names, exclude: names }).prefault({}),
  postal_codes: z.object({ include: z.array(z.string().regex(/^\d{1,5}$/)).default([]), exclude: z.array(z.string().regex(/^\d{1,5}$/)).default([]) }).prefault({}),
  size_sqm: range,
  rooms: range,
  cold_rent: z.object({ max: amount }).prefault({}), // Kaltmiete
  warm_rent: z.object({ max: amount }).prefault({}), // Warmmiete: what you actually pay
  deposit: z.object({ max: amount }).prefault({}),
  needed_by: isoDate, // reject flats that become free after this day
  commutes: z.array(z.object({ to: z.string().trim().min(1), max_minutes: z.number().positive(), by: z.enum(["transit", "bike", "car", "walk"]).default("transit") })).default([]),
  furnished: z.enum(["any", "only", "no"]).default("any"),
  allow: z.object({ swap: z.boolean().default(false), temporary: z.boolean().default(false), wbs: z.boolean().default(false) }).prefault({}),
  must_have: z.array(z.enum(Object.keys(FEATURES) as [Feature, ...Feature[]])).default([]),
  wishes: names,
  dealbreakers: names,
});
export type Filters = z.infer<typeof filtersSchema>;

export const renterSchema = z.object({
  name: z.string().default(""),
  email: z.string().default(""),
  phone: z.string().default(""),
  address: z.string().default(""),
  occupation: z.string().default(""),
  net_household_income: amount,
  adults: z.number().int().positive().nullable().default(null),
  children: z.number().int().nonnegative().nullable().default(null),
  pets: z.string().nullable().default(null),
  smoker: z.boolean().nullable().default(null),
  move_in: z.string().default(""),
  about: z.string().default(""),
});
export type Renter = z.infer<typeof renterSchema>;

export const siteSchema = z.object({
  search: z.boolean().default(true),
  apply: z.boolean().default(true),
  // Result pages to read. Empty means: build them from the filters (known sites only).
  urls: z.array(z.url({ protocol: /^https?$/ })).default([]),
});
export const sitesSchema = z.object({ sites: z.record(z.string().regex(/^[a-z0-9][a-z0-9-]*$/), siteSchema).default({}) });
export type SiteSettings = z.infer<typeof siteSchema>;

export const MODES = ["off", "approve", "auto"] as const;
export const policySchema = z.object({
  // off: only search and report. approve: every message waits for a click. auto: sends by itself.
  mode: z.enum(MODES).default("approve"),
  limits: z.object({
    messages_per_day: z.number().int().min(0).max(50).default(15),
    result_pages: z.number().int().min(1).max(5).default(3),
    ads_read_per_run: z.number().int().min(1).max(100).default(40),
    max_age_days: z.number().int().positive().default(21),
    seconds_between_pages: z.number().min(2).default(4),
  }).prefault({}),
  // Used only when an ad gives the cold rent and nothing else.
  estimated_extra_costs_per_sqm: z.number().min(0).default(3.2),
});
export type Policy = z.infer<typeof policySchema>;

export const DOCUMENT_KINDS = ["application_folder", "income", "credit", "rent_history", "identity", "other"] as const;
export const documentsSchema = z.object({
  documents: z.array(z.object({
    file: z.string().regex(/^[^/\\]+$/),
    label: z.string().min(1),
    kind: z.enum(DOCUMENT_KINDS).default("other"),
    // with_message: attach to every first message. on_request: only the person sends it.
    send: z.enum(["with_message", "on_request"]).default("on_request"),
  })).default([]),
});
export type Doc = z.infer<typeof documentsSchema>["documents"][number];

export const answersSchema = z.object({
  answers: z.record(z.string(), z.object({ question: z.string(), answer: z.string().nullable().default(null), answered_at: z.string().optional() })).default({}),
});

export const FILES = {
  filters: { path: "filters.yaml", schema: filtersSchema },
  renter: { path: "renter.yaml", schema: renterSchema },
  sites: { path: "sites.yaml", schema: sitesSchema },
  policy: { path: "policy.yaml", schema: policySchema },
  documents: { path: "documents.yaml", schema: documentsSchema },
  answers: { path: "answers.yaml", schema: answersSchema },
} as const;
export type SettingsName = keyof typeof FILES;
export type Settings<N extends SettingsName> = z.infer<(typeof FILES)[N]["schema"]>;
