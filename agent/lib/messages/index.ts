// The message to the landlord. The person writes it once; code fills in the blanks. The agent may
// add one personal line, which has to pass the check below. Nothing else in it is generated.
import type { Context } from "../core/context";
import type { Listing } from "../core/store";
import { euro, norm, squash } from "../core/text";

export const PLACEHOLDERS: Record<string, string> = {
  greeting: "Hallo <Name>, or Guten Tag, when no name is known",
  title: "the ad's title",
  place: "street or district of the flat",
  size: "size in m²",
  rooms: "number of rooms",
  personal_line: "one sentence about this flat, written by the agent (may be empty)",
  name: "your name",
  phone: "your phone number",
  email: "your email",
  occupation: "your occupation",
  income: "your net household income",
  move_in: "when you can move in",
};

export const STARTER_MESSAGE = `{{greeting}}

Ihre Wohnung "{{title}}" gefällt mir sehr gut, und ich würde sie gerne besichtigen. {{personal_line}}

Kurz zu mir: Ich heiße {{name}} und arbeite als {{occupation}}. Einziehen könnte ich {{move_in}}.

Meine vollständigen Unterlagen bringe ich gerne zur Besichtigung mit. Sie erreichen mich unter {{phone}} oder {{email}}.

Viele Grüße
{{name}}
`;

/** First name for private people, neutral for everyone else. Gender is never guessed. */
export function greeting(listing: Listing): string {
  const { contact_name: name, contact_kind: kind } = listing.facts;
  if (!name || kind === "company" || /gmbh|immobilien|verwaltung|wohnungs|genossenschaft|\bag\b|\bkg\b|makler|service/i.test(name)) return "Guten Tag,";
  return /^\p{L}[\p{L}'’ .-]{1,40}$/u.test(name) ? `Hallo ${name},` : "Guten Tag,";
}

export interface Rendered {
  text: string;
  /** Why this text must not go out. */
  problems: string[];
}

export function render(ctx: Context, listing: Listing, template = "default", personalLine = ""): Rendered {
  const source = ctx.messages[template];
  if (!source) return { text: "", problems: [template === "default" ? "there is no message yet: write it on the Message page" : `there is no message called "${template}"`] };
  const r = ctx.renter;
  const f = listing.facts;
  const values: Record<string, string> = {
    greeting: greeting(listing),
    title: listing.title,
    place: f.street || f.place || listing.search_city || "",
    size: f.size_sqm ? `${String(f.size_sqm).replace(".", ",")} m²` : "",
    rooms: f.rooms ? String(f.rooms).replace(".", ",") : "",
    personal_line: personalLine,
    name: r.name, phone: r.phone, email: r.email, occupation: r.occupation,
    income: r.net_household_income ? euro(r.net_household_income).replace("€", "").replace(/,/g, ".") + " €" : "",
    move_in: r.move_in,
  };
  const problems: string[] = [];
  const text = source.replace(/\{\{\s*([a-z_]+)\s*\}\}/g, (whole, key: string) => {
    if (!(key in values)) problems.push(`unknown placeholder ${whole}`);
    else if (!values[key] && key !== "personal_line") problems.push(`${key.replace(/_/g, " ")} is missing`);
    return values[key] ?? whole;
  });
  if (/\{\{|\}\}|\bTODO\b|\[(?:name|your|dein|ihr)[^\]]*\]/i.test(text)) problems.push("the message still has a blank to fill in");
  if (personalLine) problems.push(...checkPersonalLine(personalLine, listing, ctx));
  return { text: text.replace(/[ \t]+$/gm, "").replace(/ {2,}/g, " ").replace(/\n{3,}/g, "\n\n").trim(), problems: [...new Set(problems)] };
}

/** One short sentence about the flat: no contact data, no links, no numbers that nobody stated. */
export function checkPersonalLine(line: string, listing: Listing, ctx: Context): string[] {
  const problems: string[] = [];
  if (line.length > 300 || line.includes("\n")) problems.push("the personal line is longer than one or two sentences");
  if (/https?:|www\.|@|\b[A-Z]{2}\d{2}\s?\d{4}/.test(line)) problems.push("the personal line contains a link, an address or an account number");
  const known = `${listing.title} ${listing.text ?? ""} ${JSON.stringify(ctx.renter)}`;
  for (const n of line.match(/\d+(?:[.,]\d+)?/g) ?? []) if (!known.includes(n)) problems.push(`the personal line mentions ${n}, which neither the ad nor your profile says`);
  return problems;
}

/** Same text, whatever a form does to whitespace. */
export const sameText = (a: string, b: string) => squash(a) === squash(b);
export const messageFile = (name: string) => `messages/${norm(name).replace(/ /g, "-") || "default"}.md`;
