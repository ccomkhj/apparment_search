import { claudeStatus } from "../../agent/lib/claude/cli";
import { Notice, type Query } from "../_components/ui";
import { Chat } from "./chat";

export const dynamic = "force-dynamic";

export default async function ChatPage({ searchParams }: { searchParams: Query }) {
  const claude = await claudeStatus();
  return (
    <>
      <h1>Agent</h1>
      <p className="sub">Say “Set me up” for the interview, paste a link and ask whether the flat is good, or say what changed. It asks before it saves or decides anything for you. It runs on your own Claude Code and counts towards your Claude plan.</p>
      <Notice q={await searchParams} />
      {!claude.ready && <p className="card need">{claude.problem}</p>}
      <Chat />
    </>
  );
}
