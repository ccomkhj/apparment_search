import Link from "next/link";
import type { Context } from "../../agent/lib/core/context";
import type { Listing, Status } from "../../agent/lib/core/store";
import { scoreOf } from "../../agent/lib/listings";
import { factsLine } from "../../agent/lib/report";
import { approveFlat, skipFlat } from "../actions";

export const LABEL: Record<Status, string> = {
  shortlisted: "to look at", filtered: "filtered out", matched: "good match", maybe: "your call", passed: "not for you", approved: "will be sent", blocked: "needs an answer", sending: "being sent", unclear: "sent?",
  applied: "message sent", replied: "replied", viewing: "viewing", offer: "offer", rejected: "rejected", withdrawn: "withdrawn", closed: "ad gone", skipped: "skipped", duplicate: "same flat twice",
};

export type Query = Promise<Record<string, string | undefined>>;

export function Notice({ q }: { q: Record<string, string | undefined> }) {
  if (q.error) return <p className="card need error" role="alert" style={{ whiteSpace: "pre-wrap" }}>{q.error}</p>;
  return q.ok ? <p className="card done saved" role="status">{q.ok}</p> : null;
}

export function FlatCard({ ctx, flat, tone, children }: { ctx: Context; flat: Listing; tone?: "need" | "done"; children?: React.ReactNode }) {
  const a = flat.assessment;
  const open = a?.open?.length ? a.open : flat.status === "maybe" ? flat.match?.unknown ?? [] : [];
  return (
    <div className={`card ${tone ?? ""}`}>
      <span className="fit" title="How well it fits, 0 to 100">{scoreOf(flat)}</span>
      <h3><Link href={`/flats/${flat.id}`}>{flat.title || "Untitled ad"}</Link></h3>
      <p className="meta">{factsLine(ctx, flat)} · {flat.site} · <span className="pill">{LABEL[flat.status]}</span></p>
      {a?.summary && <p>{a.summary}</p>}
      {open.length > 0 && <ul>{open.map((o: string) => <li key={o}>{o}</li>)}</ul>}
      {children}
    </div>
  );
}

export function Decide({ id, back = "/" }: { id: string; back?: string }) {
  return (
    <div className="actions">
      <form action={approveFlat}><input type="hidden" name="id" value={id} /><input type="hidden" name="back" value={back} /><button className="primary">Write to them</button></form>
      <form action={skipFlat}><input type="hidden" name="id" value={id} /><input type="hidden" name="back" value={back} /><button>Skip</button></form>
    </div>
  );
}
