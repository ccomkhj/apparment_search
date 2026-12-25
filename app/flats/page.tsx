import Link from "next/link";
import { exists, view } from "../../agent/lib/core/context";
import type { Status } from "../../agent/lib/core/store";
import { scoreOf } from "../../agent/lib/listings";
import { factsLine } from "../../agent/lib/report";
import { LABEL, Notice, type Query } from "../_components/ui";
import { addFlat } from "../actions";

export const dynamic = "force-dynamic";

const VIEWS: Record<string, [string, Status[]]> = {
  sent: ["Messages sent", ["applied", "unclear", "sending", "replied", "viewing", "offer", "rejected", "withdrawn"]],
  open: ["In the works", ["shortlisted", "matched", "maybe", "approved", "blocked"]],
  no: ["Judged, not for you", ["passed", "skipped", "closed"]],
  filtered: ["Filtered out", ["filtered"]],
  twice: ["Repeats", ["duplicate"]],
};

export default async function Flats({ searchParams }: { searchParams: Query }) {
  const q = await searchParams;
  if (!(await exists())) return <p>Start on the <Link href="/">Today</Link> page.</p>;
  return view((ctx) => {
    const show = q.show && VIEWS[q.show] ? q.show : ctx.store.byStatus(...VIEWS.sent[1]).length ? "sent" : "open";
    const sentAt = (l: { application?: Record<string, any>; status_at: string }) => l.application?.sent_at ?? l.application?.began_at ?? l.status_at;
    const flats = ctx.store.byStatus(...VIEWS[show][1]).sort((a, b) => (show === "sent" ? sentAt(b).localeCompare(sentAt(a)) : scoreOf(b) - scoreOf(a) || b.found_at.localeCompare(a.found_at)));
    return (
      <>
        <h1>Flats</h1>
        <p className="sub">{ctx.store.listings.size} ads seen so far. A flat that has a message is never written to again, on any site.</p>
        <Notice q={q} />
        <div className="filters">{Object.entries(VIEWS).map(([key, [label, statuses]]) => <Link key={key} href={`/flats?show=${key}`} className={`pill ${show === key ? "on" : ""}`}>{label} {ctx.store.byStatus(...statuses).length}</Link>)}</div>
        {flats.length === 0 ? <p className="note">Nothing here yet.</p> : (
          <div className="scroll"><table>
            <thead><tr>{show === "sent" && <th>Sent</th>}<th>Flat</th><th>{show === "filtered" || show === "no" ? "Why" : "Status"}</th><th>Site</th></tr></thead>
            <tbody>{flats.slice(0, 300).map((l) => (
              <tr key={l.id}>
                {show === "sent" && <td className="n">{sentAt(l).slice(0, 10)}</td>}
                <td><Link href={`/flats/${l.id}`}>{l.title || "Untitled ad"}</Link><br /><span className="note">{factsLine(ctx, l)}</span></td>
                <td>{show === "filtered" ? <span className="note">{l.match?.rejects.join("; ")}</span> : show === "no" && l.assessment?.no?.length ? <span className="note">{l.assessment.no.join("; ")}</span> : <span className="pill">{LABEL[l.status]}</span>}</td>
                <td className="note">{l.site}</td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
        <h2>Add one you found yourself</h2>
        <form action={addFlat} className="actions"><input type="text" name="url" placeholder="Address of the ad" aria-label="Address of the ad" required /><button>Add</button></form>
      </>
    );
  });
}
