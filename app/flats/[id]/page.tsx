import { notFound } from "next/navigation";
import { attachments, gate } from "../../../agent/lib/applications";
import { view } from "../../../agent/lib/core/context";
import { scoreOf } from "../../../agent/lib/listings";
import { render } from "../../../agent/lib/messages";
import { factsLine } from "../../../agent/lib/report";
import { Decide, LABEL, Notice, type Query } from "../../_components/ui";
import { setStatus, skipFlat, wasNotSent, wasSent, wroteMyself } from "../../actions";

export const dynamic = "force-dynamic";

export default async function Flat({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Query }) {
  const { id } = await params;
  const q = await searchParams;
  return view((ctx) => {
    const l = ctx.store.listings.get(id);
    if (!l) notFound();
    const app = l.application ?? {};
    const contacted = ["applied", "replied", "viewing", "offer", "rejected", "withdrawn"].includes(l.status);
    const undecided = ["shortlisted", "matched", "maybe", "passed", "filtered", "skipped"].includes(l.status);
    const g = contacted ? null : gate(ctx, id);
    const preview = contacted || app.message ? null : render(ctx, l, l.assessment?.template, l.assessment?.personal_line);
    const files = attachments(ctx, l);
    const back = `/flats/${id}`;
    const Id = () => <><input type="hidden" name="id" value={id} /><input type="hidden" name="back" value={back} /></>;
    return (
      <>
        <h1>{l.title}</h1>
        <p className="sub">{factsLine(ctx, l)} · <span className="pill">{LABEL[l.status]}</span> · <a href={l.url} target="_blank" rel="noreferrer">Open the ad on {l.site}</a></p>
        <Notice q={q} />
        {undecided && <Decide id={id} back={back} />}
        <div className="actions">
          {!contacted && !["sending", "unclear", "duplicate"].includes(l.status) && <form action={wroteMyself}><Id /><button>I wrote to them myself</button></form>}
          {l.status === "approved" && <form action={skipFlat}><Id /><button>Do not write after all</button></form>}
          {l.status === "unclear" && <><form action={wasSent}><Id /><button className="primary">It was sent</button></form><form action={wasNotSent}><Id /><button>It was not, try again</button></form></>}
          {contacted && <form action={setStatus}><Id /><select name="status" aria-label="New status" defaultValue="viewing">{["replied", "viewing", "offer", "rejected", "withdrawn"].map((s) => <option key={s}>{s}</option>)}</select><button>Set status</button></form>}
        </div>

        {l.replies?.length ? <><h2>Replies</h2>{l.replies.map((r) => <p key={r.at + r.summary}><b>{r.at.slice(0, 10)}</b> {r.summary}</p>)}</> : null}
        {app.sent_at && <><h2>Sent {app.sent_at.slice(0, 10)}</h2><p className="note">{app.evidence}{app.attached?.length ? ` · with ${app.attached.join(", ")}` : ""}</p></>}
        {app.message && <div className="card"><pre className="text">{app.message}</pre></div>}
        {g && !g.allow && <><h2>Why no message goes out right now</h2><ul>{g.blockers.map((b) => <li key={b}>{b}</li>)}</ul></>}
        {preview?.text && (
          <>
            <h2>The message it would get</h2>
            <div className="card"><pre className="text">{preview.text}</pre></div>
            <p className="note">{files.attach.length ? `With ${files.attach.map((d) => d.label).join(", ")}. ` : "Without attachments. "}{files.held_back.map((d) => `${d.label} stays here: ${d.why}. `)}</p>
          </>
        )}

        <h2>How it fits · {scoreOf(l)}</h2>
        {l.assessment?.summary && <p>{l.assessment.summary}</p>}
        <ul>
          {[...new Set([...(l.assessment?.no ?? []), ...(l.match?.rejects ?? [])])].map((x: string) => <li key={x} className="error">{x}</li>)}
          {[...new Set([...(l.assessment?.open ?? []), ...(l.match?.unknown ?? []).map((u) => `not confirmed: ${u}`), ...(l.match?.flags ?? [])])].map((x: string) => <li key={x}>{x}</li>)}
          {l.match?.reasons.map((x) => <li key={x} className="note">{x}</li>)}
          {l.assessment?.commutes?.map((c: any) => <li key={c.to}>{c.minutes ?? "?"} min to {c.to} <span className="note">({c.how})</span></li>)}
          {l.assessment?.wishes?.map((w: any) => <li key={w.wish}>{w.wish}: {w.met} <span className="note">({w.why})</span></li>)}
        </ul>
        {l.urls.length > 1 && <><h2>Also found at</h2><ul>{l.urls.slice(1).map((u) => <li key={u}><a href={u} target="_blank" rel="noreferrer">{u}</a></li>)}</ul></>}
        <h2>The ad</h2>
        <div className="card"><pre className="text">{l.text ?? l.card}</pre></div>
      </>
    );
  });
}
