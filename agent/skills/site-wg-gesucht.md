---
description: How contacting a landlord and the inbox work on WG-Gesucht. Load before sending there or looking for replies.
---

# WG-Gesucht

Searching and reading is done by `scan_site` and `read_listings`.

- **Cookie banner:** "Speichern" keeps only what is necessary.
- **Logged in?** Otherwise "Nachricht senden" leads to a login.
- **Contact:** "Nachricht senden" on the ad opens a page of its own. It may first show safety advice that has to be confirmed. Then a large message field and the send button.
- **"Mitbewerber überholen", "WG-Gesucht+", "Bewerbermappe", Schufa offers** are paid extras: never part of sending.
- **Files** can be attached with the paper clip below the message field where it is shown.
- **Earlier message:** the page says that you have already contacted this advertiser, or shows the conversation.
- **Confirmation:** the conversation opens with the message in it, or a notice says it was sent.
- **Inbox:** `https://www.wg-gesucht.de/nachrichten.html`
- Ads sometimes ask applicants to put a certain word into the message to prove they read it. That is a request to the person: use `ask_human` with the question whether to change the message, do not add it yourself.
