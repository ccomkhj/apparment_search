// The history: listings.jsonl (one flat per line) and an append-only events.jsonl.
// A flat stays here forever, whatever its status. That is what makes "never write twice" work.
import type { Facts } from "../listings/parse";
import type { Storage } from "./storage";
import { nowIso, today } from "./text";

export const STATUSES = [
  "shortlisted", // passes the filters on what is known so far
  "filtered", // a filter said no (kept, so it is not looked at again)
  "matched", // read and judged: worth writing to
  "maybe", // something is unconfirmed or odd: the person decides
  "passed", // judged: not for this person
  "approved", // the person said go
  "blocked", // a form asks something only the person knows
  "sending", // claimed: a message may be on its way right now
  "unclear", // may or may not have been sent: only the person can tell
  "applied", // message sent
  "replied",
  "viewing",
  "offer",
  "rejected",
  "withdrawn",
  "closed", // the ad is gone
  "skipped", // the person said no
  "duplicate", // the same flat as another record
] as const;
export type Status = (typeof STATUSES)[number];

/** The landlord has, or may have, a message from this person. */
export const CONTACTED: Status[] = ["sending", "unclear", "applied", "replied", "viewing", "offer", "rejected", "withdrawn"];

export interface Listing {
  id: string;
  site: string;
  url: string;
  urls: string[];
  title: string;
  status: Status;
  status_at: string;
  found_at: string;
  seen_at: string;
  search_city?: string;
  card: string;
  text?: string;
  read_at?: string;
  facts: Facts;
  match?: { score: number; rejects: string[]; unknown: string[]; flags: string[]; reasons: string[] };
  assessment?: Record<string, any>;
  application?: Record<string, any>;
  replies?: { at: string; kind: string; summary: string }[];
  duplicate_of?: string;
}

export interface LogEvent {
  ts: string;
  day: string;
  type: string;
  listing?: string;
  data?: Record<string, any>;
}

const LISTINGS = "data/listings.jsonl";
const EVENTS = "data/events.jsonl";
const lines = (text: string | null) => (text ?? "").split("\n").filter((l) => l.trim());

export class Store {
  readonly listings = new Map<string, Listing>();
  private events_: LogEvent[] = [];
  private pending: LogEvent[] = [];

  constructor(private storage: Storage) {}

  async load(): Promise<this> {
    for (const line of lines(await this.storage.read(LISTINGS))) {
      const item = JSON.parse(line) as Listing;
      this.listings.set(item.id, item);
    }
    this.events_ = lines(await this.storage.read(EVENTS)).map((l) => JSON.parse(l) as LogEvent);
    return this;
  }

  async save(): Promise<void> {
    const all = [...this.listings.values()].sort((a, b) => (a.id < b.id ? -1 : 1));
    await this.storage.write(LISTINGS, all.map((l) => `${JSON.stringify(l)}\n`).join(""));
    if (!this.pending.length) return;
    await this.storage.append(EVENTS, this.pending.map((e) => `${JSON.stringify(e)}\n`).join(""));
    this.events_.push(...this.pending);
    this.pending = [];
  }

  get(id: string): Listing {
    const hit = this.listings.get(id);
    if (!hit) throw new Error(`No listing with id "${id}".`);
    return hit;
  }
  all = () => [...this.listings.values()];
  byStatus = (...statuses: Status[]) => this.all().filter((l) => statuses.includes(l.status));

  setStatus(listing: Listing, status: Status, data: Record<string, any> = {}) {
    const from = listing.status;
    listing.status = status;
    listing.status_at = nowIso();
    this.log("status", listing.id, { from, to: status, ...data });
  }
  log(type: string, listing?: string, data?: Record<string, any>) {
    this.pending.push({ ts: nowIso(), day: today(), type, ...(listing ? { listing } : {}), ...(data ? { data } : {}) });
  }
  events = (day?: string, type?: string) => [...this.events_, ...this.pending].filter((e) => (!day || e.day === day) && (!type || e.type === type));
}
