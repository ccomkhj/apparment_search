# apartment-search

An agent that looks for a flat for you every day. It searches the sites you list, throws away what does not fit, reads the rest, sends your message and your documents to the landlords worth writing to, and records every flat so that nobody ever hears from you twice.

It runs on your own computer, in a Chrome window where you are logged in to your apartment sites. Built on [Next.js](https://nextjs.org) and [eve](https://eve.dev).

```
 interview ──> filters, profile, message, documents            workspace/ (stays on your computer)
                      │
 Kleinanzeigen ─┐     ▼
 WG-Gesucht    ─┼─> search ─> filter ─> read ad ─> judge ─> gate ─> write once ─> report
 ImmoScout24   ─┤   (code)    (code)    (code)    (agent)  (code)   (agent)     (dashboard)
 your own sites ┘
```

## Start

You need [Node.js 24+](https://nodejs.org), Google Chrome, and a model key from the [Vercel AI Gateway](https://vercel.com/ai-gateway).

```bash
npm install
echo "AI_GATEWAY_API_KEY=your-key" >> .env.local
npm start
```

`npm start` builds the app, opens a separate Chrome window, and prints the dashboard's address and password. Then:

1. Open the dashboard and create your workspace.
2. Go to **Agent** and say "Set me up". It interviews you about the flat, your message and how much it may do alone. Or fill in **Search** and **Message** yourself.
3. Upload the documents you want to send on **Message**.
4. Log in to your apartment sites once, in the Chrome window that opened. The agent never sees your passwords.

From then on it runs every morning at 6:30 for as long as `npm start` is running.

## What you can set

| | |
|---|---|
| **Location** | Cities with a radius, districts you prefer, allow or rule out, postal codes, the longest commute to up to three places |
| **Rent** | Warm (*Warmmiete*) and cold (*Kaltmiete*) limits, deposit |
| **Flat** | m², rooms, move-in date, furnished or not, must-haves such as a balcony or a kitchen, wishes and dealbreakers in your own words |
| **Hidden unless you want them** | Flat swaps, temporary lets, flats that need a WBS, people who are looking themselves |
| **Sites** | Switch each one on or off for searching and for sending. Add any other site by pasting the address of its result page |

| Site | State |
|---|---|
| Kleinanzeigen, WG-Gesucht | Searches come from your filters in about 20 large cities. Checked against the live sites. |
| ImmoScout24 | Searches come from your filters, but could not be checked: the site showed a bot check. If the results look wrong, paste your own search address. |
| Immowelt, housing companies, cooperatives | Paste the address of a result page. |

## How much it does alone

| Setting | What happens |
|---|---|
| Only search and report | Nothing is sent. |
| Prepare messages, wait for my click (**default**) | You click "Write to them" on the dashboard. The message goes out on the next run, or right away if you ask the agent. |
| Send to every clear match by itself | Goes out without asking if every filter is confirmed by the ad and nothing about it is odd. Everything else still waits for you. |

These rules are code, not requests to a model:

- **One message per flat.** A flat is marked as being written to *before* anything is typed. If the run dies half way, it is never retried by itself; you are asked whether the message arrived. The same flat on another site, or posted again, counts as the same flat.
- **Your words.** The browser refuses any long text other than your message, and nothing can be typed unless a flat is claimed.
- **Your documents.** Only files you marked "with every message" are attached. ID papers need your click for each flat.
- **A daily limit**, 15 messages unless you change it.
- **No guessing.** If a form asks something you never answered, that flat waits. You answer once and the answer is reused.
- **No walls climbed.** A login page or bot check ends that site for the day and shows up on the dashboard.

## Good to know

- **The computer must be on and awake.** A run that falls into its sleep is skipped, not caught up. On a Mac, `caffeinate -s npm start` keeps it awake on mains power. Good flats go within hours, so several runs a day are worth it: `APARTMENT_CRON="30 6,12,18 * * *"` in `.env.local`, then restart. All settings are in [.env.example](.env.example).
- **The sites' terms.** Many restrict automated use and may limit or close an account. The app reads slowly, a few pages per site, and gets around nothing, but the risk is yours. Keep the daily limit low.
- **Fake ads.** Offers with typical signs (landlord abroad, deposit before a viewing, keys by post) are held back for you. Never pay before you have seen the flat. Do not send ID, credit report or pay slips with a first message.
- **Your data.** Everything personal is in `workspace/`, which git ignores. Back it up yourself: it also holds the record of who you wrote to. What the agent reads, including your profile and the ads, goes to the model provider.

## Development

```bash
npm run typecheck
npm test            # rules, parsers, filters: offline, seconds
npm run test:e2e    # the built app, its schedule and Chrome against a fake rental site: about 3 minutes
```

[AGENTS.md](AGENTS.md) explains the code.

MIT
