"use client";

import { useEveAgent } from "eve/react";

const SUGGESTIONS = ["Set me up.", "Run the daily apartment run.", "Write to the flats I approved, now.", "What is waiting for me?"];

export function Chat() {
  const agent = useEveAgent();
  const resuming = agent.status === "resuming";
  const send = (text: string) => {
    if (text.trim() && !resuming) void agent.send(text.trim());
  };
  return (
    <>
      <div className="chat">
        {agent.messages.map((message) => (
          <div key={message.id} className={`msg ${message.role === "user" ? "user" : ""}`}>
            {message.parts.map((part, index) => {
              if (part.type === "text") return <p key={part.id ?? index}>{part.text}</p>;
              if (part.type === "tool") {
                const open = part.interaction && part.interaction.status === "open";
                return (
                  <div key={part.callId} className="tool">
                    {part.label} · {part.state}
                    {open && (
                      <div className="actions">
                        <span>{part.interaction!.request?.prompt ?? "Allow this?"}</span>
                        <button className="primary" onClick={() => void agent.respond([{ interactionId: part.interaction!.interactionId, optionId: "approve" }])}>Approve</button>
                        <button onClick={() => void agent.respond([{ interactionId: part.interaction!.interactionId, optionId: "deny" }])}>Deny</button>
                      </div>
                    )}
                  </div>
                );
              }
              return null;
            })}
          </div>
        ))}
        {agent.messages.length === 0 && (
          <div className="actions">{SUGGESTIONS.map((s) => <button key={s} onClick={() => send(s)}>{s}</button>)}</div>
        )}
      </div>
      {agent.error && <p className="error">{String(agent.error.message ?? agent.error)}</p>}
      <form
        className="composer"
        onSubmit={(event) => {
          event.preventDefault();
          const input = event.currentTarget.elements.namedItem("message") as HTMLInputElement;
          send(input.value);
          input.value = "";
        }}
      >
        <input type="text" name="message" placeholder="Message the agent" disabled={resuming} autoComplete="off" />
        <button className="primary" disabled={resuming}>Send</button>
      </form>
    </>
  );
}
