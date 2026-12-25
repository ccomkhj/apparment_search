import Link from "next/link";
import { exists, view } from "../../agent/lib/core/context";
import { FEATURES } from "../../agent/lib/core/settings";
import { searchesFor, siteFor } from "../../agent/lib/sites/catalog";
import { Notice, type Query } from "../_components/ui";
import { saveFilters, savePolicy, saveSites } from "../actions";

export const dynamic = "force-dynamic";

const Num = ({ name, value, label, step = "any" }: { name: string; value: number | null; label: string; step?: string }) => <input type="number" name={name} min="0" step={step} defaultValue={value ?? ""} placeholder={label} aria-label={label} />;
const Field = ({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) => <div className="field"><span>{label}</span>{children}{hint && <small>{hint}</small>}</div>;
const Check = ({ name, value, on, children }: { name: string; value?: string; on: boolean; children: React.ReactNode }) => <label><input type="checkbox" name={name} value={value ?? "on"} defaultChecked={on} />{children}</label>;

export default async function Search({ searchParams }: { searchParams: Query }) {
  const q = await searchParams;
  if (!(await exists())) return <p>Start on the <Link href="/">Today</Link> page.</p>;
  return view(({ filters: f, sites, policy }) => (
    <>
      <h1>Search</h1>
      <p className="sub">What you want, where to look, and how much the agent may do alone.</p>
      <Notice q={q} />

      <h2>What you want</h2>
      <form action={saveFilters} className="card">
        <div className="grid">
          <Field label="City" hint="Kilometres around it, 0 for the city only">{[0, 1, 2].map((i) => <div key={i} className="pair"><input type="text" name={`city${i}`} defaultValue={f.cities[i]?.name ?? ""} placeholder={i ? "Another city" : "Hamburg"} aria-label={`City ${i + 1}`} /><Num name={`radius${i}`} value={f.cities[i]?.radius_km ?? null} label="km around" /></div>)}</Field>
          <Field label="Size in m²"><div className="pair"><Num name="size_min" value={f.size_sqm.min} label="from" /><Num name="size_max" value={f.size_sqm.max} label="to" /></div></Field>
          <Field label="Rooms" hint="Living room and bedrooms. Kitchen and bathroom do not count."><div className="pair"><Num name="rooms_min" value={f.rooms.min} label="from" step="0.5" /><Num name="rooms_max" value={f.rooms.max} label="to" step="0.5" /></div></Field>
          <Field label="Warm rent, at most (Warmmiete)" hint="With running costs and heating: what you pay each month"><Num name="warm_max" value={f.warm_rent.max} label="€ per month" /></Field>
          <Field label="Cold rent, at most (Kaltmiete)" hint="Optional. The bare rent."><Num name="cold_max" value={f.cold_rent.max} label="€ per month" /></Field>
          <Field label="Deposit, at most"><Num name="deposit_max" value={f.deposit.max} label="€" /></Field>
          <Field label="Needed by" hint="Flats that become free later are hidden"><input type="date" name="needed_by" defaultValue={f.needed_by ?? ""} aria-label="Needed by" /></Field>
          <Field label="Furnished"><select name="furnished" defaultValue={f.furnished} aria-label="Furnished"><option value="any">does not matter</option><option value="no">no</option><option value="only">only furnished</option></select></Field>
          <Field label="Kind"><div className="checks">{(["apartment", "room", "house"] as const).map((k) => <Check key={k} name="kinds" value={k} on={f.kinds.includes(k)}>{k}</Check>)}</div></Field>
        </div>

        <h2>Location</h2>
        <div className="grid">
          <Field label="Districts you prefer" hint="Shown first. Separate with commas."><textarea name="prefer" rows={2} defaultValue={f.districts.prefer.join(", ")} aria-label="Districts you prefer" /></Field>
          <Field label="Only these districts" hint="Leave empty unless you are strict"><textarea name="include" rows={2} defaultValue={f.districts.include.join(", ")} aria-label="Only these districts" /></Field>
          <Field label="Never these districts"><textarea name="exclude" rows={2} defaultValue={f.districts.exclude.join(", ")} aria-label="Never these districts" /></Field>
          <Field label="Only these postal codes" hint="The first digits are enough: 227"><input type="text" name="plz_include" defaultValue={f.postal_codes.include.join(", ")} aria-label="Only these postal codes" /></Field>
          <Field label="Never these postal codes"><input type="text" name="plz_exclude" defaultValue={f.postal_codes.exclude.join(", ")} aria-label="Never these postal codes" /></Field>
        </div>
        <Field label="Longest way to" hint="The agent looks up the travel time for each flat">{[0, 1, 2].map((i) => <div key={i} className="row"><input type="text" name={`to${i}`} defaultValue={f.commutes[i]?.to ?? ""} placeholder={i ? "Another place" : "Work, school: an address"} aria-label={`Destination ${i + 1}`} /><Num name={`minutes${i}`} value={f.commutes[i]?.max_minutes ?? null} label="minutes" /><select name={`by${i}`} defaultValue={f.commutes[i]?.by ?? "transit"} aria-label="How"><option value="transit">public transport</option><option value="bike">bike</option><option value="car">car</option><option value="walk">on foot</option></select></div>)}</Field>

        <h2>The flat</h2>
        <Field label="Must have" hint="If the ad does not mention it, you are asked instead of the flat being thrown away"><div className="checks">{Object.entries(FEATURES).map(([k, label]) => <Check key={k} name="must_have" value={k} on={f.must_have.includes(k as keyof typeof FEATURES)}>{label}</Check>)}</div></Field>
        <div className="grid" style={{ marginTop: 16 }}>
          <Field label="Nice to have" hint="One per line, in your own words. Good ones move a flat up."><textarea name="wishes" rows={4} defaultValue={f.wishes.join("\n")} aria-label="Nice to have" /></Field>
          <Field label="Dealbreakers" hint="One per line. The agent reads every ad for these."><textarea name="dealbreakers" rows={4} defaultValue={f.dealbreakers.join("\n")} aria-label="Dealbreakers" /></Field>
          <Field label="Also show me"><div className="checks"><Check name="allow_swap" on={f.allow.swap}>flat swaps</Check><Check name="allow_temporary" on={f.allow.temporary}>temporary lets</Check><Check name="allow_wbs" on={f.allow.wbs}>flats that need a WBS</Check></div></Field>
        </div>
        <div className="actions"><button className="primary">Save filters</button></div>
      </form>

      <h2>Where to look</h2>
      <form action={saveSites} className="card">
        <p className="note">Without an address of its own, a site is searched with your filters above. With one, exactly that page is read: search on the site, sort by newest, and paste the address here, one per line.</p>
        {Object.entries(sites).map(([key, s]) => {
          const site = siteFor(key, s);
          const { searches, problem } = searchesFor(site, s, f);
          return (
            <fieldset key={key} style={{ border: 0, borderTop: "1px solid var(--line)", padding: "14px 0", margin: 0 }}>
              <div className="checks">
                <b style={{ minWidth: 130 }}>{site.name}</b>
                <Check name={`${key}:search`} on={s.search}>search here</Check>
                <Check name={`${key}:apply`} on={s.apply}>send messages here</Check>
                {!["kleinanzeigen", "wg-gesucht", "immobilienscout24", "immowelt"].includes(key) && <Check name={`${key}:remove`} on={false}>remove</Check>}
              </div>
              <p className="note">{site.note} {!s.urls.length && searches.map((x, i) => <a key={x.url} href={x.url} target="_blank" rel="noreferrer">{i ? " · " : "See the search: "}{x.city}</a>)}</p>
              {s.search && problem && <p className="error">{problem}</p>}
              <textarea name={`${key}:urls`} rows={Math.max(1, s.urls.length)} defaultValue={s.urls.join("\n")} placeholder="https://… your own search address (optional)" aria-label={`${site.name} search addresses`} />
            </fieldset>
          );
        })}
        <Field label="Add a site" hint="A housing company, a cooperative, any site with a list of flats"><div className="row" style={{ gridTemplateColumns: "1fr 3fr" }}><input type="text" name="new_name" placeholder="Name" aria-label="Name of the new site" /><input type="url" name="new_url" placeholder="Address of its result page" aria-label="Address of its result page" /></div></Field>
        <div className="actions"><button className="primary">Save sites</button></div>
      </form>

      <h2>How much it may do alone</h2>
      <form action={savePolicy} className="card">
        <div className="grid">
          <Field label="Sending"><select name="mode" defaultValue={policy.mode} aria-label="Sending"><option value="off">only search and report</option><option value="approve">prepare messages, wait for my click</option><option value="auto">send to every clear match by itself</option></select></Field>
          <Field label="Messages per day, at most"><Num name="messages_per_day" value={policy.limits.messages_per_day} label="per day" step="1" /></Field>
        </div>
        <p className="note">By itself it only writes when every filter is confirmed, nothing about the ad is odd, and this flat has never had a message from you. Everything else waits on Today.</p>
        <div className="actions"><button className="primary">Save</button></div>
      </form>
    </>
  ));
}
