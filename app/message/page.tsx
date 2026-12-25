import Link from "next/link";
import { exists, view } from "../../agent/lib/core/context";
import { DOCUMENT_KINDS } from "../../agent/lib/core/settings";
import type { Listing } from "../../agent/lib/core/store";
import { PLACEHOLDERS, render } from "../../agent/lib/messages";
import { Notice, type Query } from "../_components/ui";
import { changeDocument, saveMessage, saveRenter, uploadDocument } from "../actions";

export const dynamic = "force-dynamic";

const KIND: Record<(typeof DOCUMENT_KINDS)[number], string> = { application_folder: "Application folder", income: "Proof of income", credit: "Credit report (Schufa)", rent_history: "Letter from your landlord", identity: "ID or passport", other: "Something else" };
const SENSITIVE = ["income", "credit", "identity"];
const EXAMPLE = { id: "x", title: "Helle 2-Zimmer-Wohnung mit Balkon", facts: { size_sqm: 58, rooms: 2, place: "Hamburg Altona", contact_name: "Kim Beispiel", contact_kind: "person" } } as unknown as Listing;

export default async function Message({ searchParams }: { searchParams: Query }) {
  const q = await searchParams;
  if (!(await exists())) return <p>Start on the <Link href="/">Today</Link> page.</p>;
  return view((ctx) => {
    const r = ctx.renter;
    const T = ({ name, label, value, hint, type = "text" }: { name: string; label: string; value: string | number | null; hint?: string; type?: string }) => <label className="field"><span>{label}</span><input type={type} name={name} defaultValue={value ?? ""} />{hint && <small>{hint}</small>}</label>;
    return (
      <>
        <h1>Message</h1>
        <p className="sub">What landlords get from you. All of it stays on this computer until a message goes out.</p>
        <Notice q={q} />

        <h2>About you</h2>
        <form action={saveRenter} className="card">
          <div className="grid">
            <T name="name" label="Name" value={r.name} />
            <T name="email" label="Email" value={r.email} type="email" />
            <T name="phone" label="Phone" value={r.phone} />
            <T name="address" label="Current address" value={r.address} hint="Some forms ask for it" />
            <T name="occupation" label="Occupation" value={r.occupation} />
            <T name="income" label="Net household income per month" value={r.net_household_income} type="number" hint="Forms often require it" />
            <T name="move_in" label="You can move in" value={r.move_in} hint="As it should read in the message: ab dem 1. März" />
            <T name="adults" label="Adults moving in" value={r.adults} type="number" />
            <T name="children" label="Children moving in" value={r.children} type="number" />
            <T name="pets" label="Pets" value={r.pets} hint="“none” is an answer too" />
            <label className="field"><span>Smoker</span><select name="smoker" defaultValue={r.smoker == null ? "" : r.smoker ? "yes" : "no"}><option value="">not said</option><option value="no">no</option><option value="yes">yes</option></select></label>
          </div>
          <label className="field" style={{ marginTop: 16 }}><span>A few sentences about you</span><textarea name="about" rows={3} defaultValue={r.about} /><small>For forms with an extra field for this</small></label>
          <div className="actions"><button className="primary">Save</button></div>
        </form>

        <h2>The message</h2>
        {Object.entries(ctx.messages).map(([name, text]) => {
          const example = render(ctx, EXAMPLE, name, "Der Balkon nach hinten wäre genau das, was mir jetzt fehlt.");
          return (
            <form key={name} action={saveMessage} className="card">
              <h3>{name === "default" ? "Standard" : name}</h3>
              <input type="hidden" name="name" value={name} />
              <textarea name="text" rows={14} defaultValue={text} aria-label={`Message ${name}`} />
              <p className="note">Blanks: {Object.keys(PLACEHOLDERS).map((p) => `{{${p}}}`).join(" ")}</p>
              <div className="actions"><button className="primary">Save message</button></div>
              <h3 style={{ marginTop: 20 }}>How it reads for an example flat</h3>
              <pre className="text">{example.text}</pre>
              {example.problems.length > 0 && <p className="error">Not ready: {example.problems.join("; ")}</p>}
            </form>
          );
        })}
        <details className="card"><summary>Add another version, for example in English</summary>
          <form action={saveMessage}><label className="field"><span>Name</span><input type="text" name="name" placeholder="english" required /></label><label className="field"><span>Text</span><textarea name="text" rows={10} required /></label><div className="actions"><button className="primary">Add</button></div></form>
        </details>

        <h2>Documents</h2>
        <p className="note">Only files marked “with every message” are ever attached by the agent. Landlords may ask for income papers, a credit report or your ID only later on, and fake ads exist to collect them, so keep those back. ID papers never go out unless you approve that flat yourself.</p>
        {ctx.documents.map((d) => (
          <div key={d.file} className={`card ${d.send === "with_message" && SENSITIVE.includes(d.kind) ? "need" : ""}`}>
            <h3>{d.label}</h3>
            <p className="meta">{KIND[d.kind]} · {d.file} · {d.send === "with_message" ? "with every message" : "stays here until you send it"}</p>
            {d.send === "with_message" && SENSITIVE.includes(d.kind) && <p>This is sensitive. Better to send it by hand, once you have seen the flat.</p>}
            <form action={changeDocument} className="actions"><input type="hidden" name="file" value={d.file} /><button name="do" value="toggle">{d.send === "with_message" ? "Keep it here" : "Attach to every message"}</button><button name="do" value="remove">Delete</button></form>
          </div>
        ))}
        <form action={uploadDocument} className="card">
          <div className="grid">
            <label className="field"><span>File</span><input type="file" name="file" accept=".pdf,.png,.jpg,.jpeg" required /></label>
            <label className="field"><span>What it is</span><select name="kind" defaultValue="application_folder">{DOCUMENT_KINDS.map((k) => <option key={k} value={k}>{KIND[k]}</option>)}</select></label>
            <label className="field"><span>Name</span><input type="text" name="label" placeholder="Bewerbermappe" /></label>
          </div>
          <div className="checks" style={{ marginTop: 12 }}><label><input type="checkbox" name="with_message" />Attach to every message</label></div>
          <div className="actions"><button className="primary">Add document</button></div>
        </form>
      </>
    );
  });
}
