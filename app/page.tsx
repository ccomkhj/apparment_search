import Link from "next/link";
import { exists, view } from "../agent/lib/core/context";
import { nextTime, runTimes } from "../agent/lib/claude/schedule";
import { health } from "../agent/lib/core/health";
import { report } from "../agent/lib/report";
import { Decide, FlatCard, Notice, type Query } from "./_components/ui";
import { answerQuestion, runDaily, searchNow, sendNow, start, wasNotSent, wasSent } from "./actions";

export const dynamic = "force-dynamic";
export const maxDuration = 800;

const MODE = { off: "only searching, sending is off", approve: "messages wait for your click", auto: "sending by itself" };

export default async function Today({ searchParams }: { searchParams: Query }) {
  const q = await searchParams;
  if (!(await exists())) return <Welcome />;
  return view(async (ctx) => {
    const h = await health(ctx);
    const r = report(ctx);
    const next = nextTime(new Date(), runTimes()).toLocaleString("en-GB", { weekday: "long", hour: "2-digit", minute: "2-digit" });
    const waiting = r.unclear.length + r.questions.length + r.waiting.length + r.maybe.length;
    return (
      <>
        <h1>Today</h1>
        <p className="sub">{r.day} · {MODE[r.mode]} · {r.sent_today} of {ctx.policy.limits.messages_per_day} messages used</p>
        <Notice q={q} />
        <div className="stats">
          <div className="stat"><b>{r.sent.length}</b><span>messages sent</span></div>
          <div className="stat"><b>{r.replies.length}</b><span>replies</span></div>
          <div className="stat"><b>{waiting}</b><span>waiting for you</span></div>
          <div className="stat"><b>{r.found}</b><span>new ads seen</span></div>
        </div>

        {h.todo.length > 0 && (
          <div className="card need" style={{ marginTop: 24 }}>
            <h3>Before it can run on its own</h3>
            <ul>{h.todo.map((t) => <li key={t}>{t}</li>)}</ul>
            <p className="note">Fill it in on <Link href="/search">Search</Link> and <Link href="/message">Message</Link>, or say “Set me up” to the <Link href="/chat">agent</Link>.</p>
          </div>
        )}

        {r.replies.length > 0 && <h2>Replies</h2>}
        {r.replies.map((l) => <FlatCard key={l.id} ctx={ctx} flat={l} tone="done"><p><b>{l.replies?.at(-1)?.summary}</b></p></FlatCard>)}

        {waiting > 0 && <h2>Waiting for you</h2>}
        {r.unclear.map((l) => (
          <FlatCard key={l.id} ctx={ctx} flat={l} tone="need">
            <p>Did this message arrive? Look into your inbox on <a href={l.url} target="_blank" rel="noreferrer">{l.site}</a>. {l.application?.evidence}</p>
            <div className="actions">
              <form action={wasSent}><input type="hidden" name="id" value={l.id} /><button className="primary">Yes, it was sent</button></form>
              <form action={wasNotSent}><input type="hidden" name="id" value={l.id} /><button>No, send it again</button></form>
            </div>
          </FlatCard>
        ))}
        {r.questions.map((question) => (
          <div key={question.key} className="card need">
            <h3>{question.question}</h3>
            <p className="meta">holds up {question.listings} flat{question.listings === 1 ? "" : "s"} · your answer is reused in every later form</p>
            <form action={answerQuestion} className="actions"><input type="hidden" name="key" value={question.key} /><input type="text" name="value" aria-label={question.question} required /><button className="primary">Save</button></form>
          </div>
        ))}
        {[...r.waiting, ...r.maybe].map((l) => <FlatCard key={l.id} ctx={ctx} flat={l} tone="need"><Decide id={l.id} /></FlatCard>)}

        {r.queued.length > 0 && <><h2>Next to be written to</h2><form action={sendNow} className="actions" style={{ margin: "0 0 12px" }}><button className="primary" disabled={!h.can_send || !h.agent}>Write to them now</button><span className="note">Otherwise on the next daily run.</span></form></>}
        {r.queued.map(({ listing, blockers }) => <FlatCard key={listing.id} ctx={ctx} flat={listing}>{blockers.length > 0 && <p className="note">Held up: {blockers.join("; ")}</p>}</FlatCard>)}
        {r.sent.length > 0 && <h2>Sent today</h2>}
        {r.sent.map((l) => <FlatCard key={l.id} ctx={ctx} flat={l} tone="done" />)}

        <h2>Sites today</h2>
        {r.scans.length > 0 ? (
          <div className="scroll"><table>
            <thead><tr><th>Site</th><th>Ads</th><th>New</th><th>Passed the filters</th><th>Problem</th></tr></thead>
            <tbody>{r.scans.map((s, i) => <tr key={i}><td>{s.site}</td><td className="n">{s.seen}</td><td className="n">{s.new}</td><td className="n">{s.shortlisted}</td><td className="error">{s.problem ?? ""}</td></tr>)}</tbody>
          </table></div>
        ) : <p className="note">Nothing searched yet today.</p>}
        {r.filter_reasons.length > 0 && <p className="note">Filtered out: {r.filter_reasons.map(([why, n]) => `${why} (${n})`).join(", ")}. <Link href="/flats?show=filtered">Look through them</Link></p>}
        <div className="actions">
          <form action={runDaily}><button disabled={!h.can_search || !h.agent}>Do the daily run now</button></form>
          <form action={searchNow}><button disabled={!h.can_search}>Only search</button></form>
          <span className="note">Next daily run: {next}. Only searching takes a few minutes, sends nothing and does not use your Claude plan.</span>
        </div>
        {r.notes.length > 0 && <><h2>Notes from the agent</h2><ul>{r.notes.map((n, i) => <li key={i}>{n}</li>)}</ul></>}
      </>
    );
  });
}

function Welcome() {
  return (
    <>
      <h1>Welcome</h1>
      <p className="sub">Your own apartment search. It looks every day, throws away what does not fit, and writes to each landlord once.</p>
      <div className="card need">
        <h3>How it goes</h3>
        <ol>
          <li>Create your private workspace. It stays on this computer.</li>
          <li>Say “Set me up” to the <Link href="/chat">agent</Link>. It interviews you about the flat you want, or you fill in <Link href="/search">Search</Link> and <Link href="/message">Message</Link> yourself.</li>
          <li>Log in to your apartment sites once, in the Chrome window that opened with this app.</li>
          <li>Decide whether messages wait for your click or go out by themselves.</li>
        </ol>
        <form action={start}><button className="primary">Create my workspace</button></form>
      </div>
    </>
  );
}
