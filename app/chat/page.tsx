import { Chat } from "./chat";

export default function ChatPage() {
  return (
    <>
      <h1>Agent</h1>
      <p className="sub">Say “Set me up” for the interview, paste a link and ask whether the flat is good, or say what changed. It asks before it saves or decides anything for you.</p>
      <Chat />
    </>
  );
}
