"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import type { Line, Overview } from "../../agent/lib/claude/runs";
import { answerPending, sayToAgent, startNewChat, stopAgent } from "../actions";

type View = Omit<Overview, "pending"> & { pending: { id: string; question: string; details: string }[] };

const SUGGESTIONS = ["Set me up.", "What is waiting for me?", "Change what I am looking for."];
const DOING = { daily: "The daily run is going on.", send: "Writing to the landlords you approved.", chat: "Working on it." };

/** Steps in a row are one line, so the words stand out. */
function Lines({ lines }: { lines: Line[] }) {
  const groups: Line[] = [];
  for (const line of lines) {
    const last = groups.at(-1);
    if (line.who === "step" && last?.who === "step") groups[groups.length - 1] = { who: "step", text: `${last.text} · ${line.text}` };
    else groups.push(line);
  }
  return groups.map((l, i) => (l.who === "step" ? <p key={i} className="tool">{l.text}</p> : <div key={i} className={`msg ${l.who === "person" ? "user" : ""} ${l.who === "problem" ? "error" : ""}`}><p>{l.text}</p></div>));
}

export function Chat() {
  const [view, setView] = useState<View>();
  const [problem, setProblem] = useState<string>();
  const [pending, begin] = useTransition();
  const end = useRef<HTMLDivElement>(null);
  const refresh = useCallback(async () => {
    const response = await fetch("/api/agent", { cache: "no-store" }).catch(() => undefined);
    if (response?.ok) setView(await response.json());
  }, []);
  const running = Boolean(view?.running);
  useEffect(() => {
    void refresh();
    const timer = setInterval(refresh, running ? 1000 : 4000);
    return () => clearInterval(timer);
  }, [refresh, running]);
  const count = (view?.lines.length ?? 0) + (view?.pending.length ?? 0);
  useEffect(() => {
    if (count) end.current?.scrollIntoView({ block: "nearest" });
  }, [count]);
  const act = (fn: () => Promise<string | undefined>) =>
    begin(async () => {
      setProblem(await fn());
      await refresh();
    });
  if (!view) return <p className="note">Loading …</p>;
  const busy = running || pending;
  return (
    <>
      <div className="chat">
        <Lines lines={view.lines} />
        {view.pending.map((p) => (
          <div key={p.id} className="card need">
            <pre className="text">{p.question}</pre>
            <details><summary className="note">All the details</summary><pre className="text note">{p.details}</pre></details>
            <div className="actions">
              <button className="primary" disabled={pending} onClick={() => act(() => answerPending(p.id, true))}>Approve</button>
              <button disabled={pending} onClick={() => act(() => answerPending(p.id, false))}>Deny</button>
            </div>
          </div>
        ))}
        {view.running && <div className="actions" role="status"><span className="note">{DOING[view.running.kind]}</span><button onClick={() => act(stopAgent)}>Stop</button></div>}
        {!view.lines.length && !running && <div className="actions">{SUGGESTIONS.map((s) => <button key={s} disabled={busy} onClick={() => act(() => sayToAgent(s))}>{s}</button>)}</div>}
        <div ref={end} />
      </div>
      {problem && <p className="error" role="alert">{problem}</p>}
      <form
        className="composer"
        onSubmit={(event) => {
          event.preventDefault();
          const form = event.currentTarget;
          const text = (form.elements.namedItem("message") as HTMLInputElement).value;
          if (!text.trim() || busy) return;
          form.reset();
          act(() => sayToAgent(text));
        }}
      >
        <input type="text" name="message" aria-label="Message the agent" placeholder={running ? "You can write again when it is done" : "Message the agent"} autoComplete="off" />
        <button className="primary" disabled={busy}>Send</button>
      </form>
      {view.lines.length > 0 && !running && <p className="note"><button onClick={() => act(startNewChat)}>Start a new conversation</button></p>}
      {view.last && (
        <details className="card" open={view.running != null && view.running.kind !== "chat"} style={{ marginTop: 32 }}>
          <summary>{view.last.kind === "daily" ? "The last daily run" : "The last time it sent messages"}, {new Date(view.last.started).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}</summary>
          <div className="chat" style={{ marginTop: 12 }}><Lines lines={view.last.lines} /></div>
        </details>
      )}
    </>
  );
}
