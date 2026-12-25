---
description: Send the person's message to landlords through the site's contact form in the browser, once per flat, and record the outcome. Use for the send queue. Never use it for a listing begin_application refuses.
---

# Apply

You write to a real person in someone's name. One listing at a time, start to finish. Load the skill of the site first (`site-kleinanzeigen`, `site-wg-gesucht`, `site-immobilienscout24`, `site-other`).

The browser tools are on the `browser` connection: find them with `eve__search`, call them with `eve__tool`. Open the ad with `new_page` and pass that page's `pageId` on every call. Read a page with `take_snapshot`, act on the element ids it returns, take a new snapshot after every change, and `close_page` when you are done with the listing. Typing is refused unless a listing is claimed.

## Each listing

1. **Open the ad** and look: still online, logged in, contact form there, and **no earlier message** from the person to this landlord about this flat.
   - Login page or bot check: `add_note` ("<site>: please log in again in the agent's Chrome"), and leave out every listing of this site. Nothing was claimed, nothing is lost.
   - Ad gone: `finish_application` with `ad_gone`. An earlier message is there: `already_contacted`. Contact only by email, phone, after registering or with a paid membership: `needs_person`, saying how. Next listing.
2. **`begin_application`.** From here on this flat counts as written to until you say otherwise. Refused: next listing.
3. **Fill in the form.**
   - Message: the returned text, unchanged. If the site puts its own suggested text in the field, replace all of it.
   - Contact fields from `renter`, other fields from `renter` and `answers`. Optional fields without an answer stay empty.
   - A required field without an answer: close the form without sending, then `ask_human`. Never pick something plausible, not even in a yes/no field.
   - Attachments: upload the returned paths if the form takes files. If it does not, send without them and `add_note` once per site. Nothing else is ever uploaded.
   - Leave optional extras alone: newsletters, saved searches, financing offers, "Bonitätscheck", sharing a profile. If sending turns out to need a paid membership: `needs_person`.
4. **Read it once more.** Snapshot: right ad, whole message, right name, nothing you did not put there.
5. **Press send once.** Wait for the confirmation.
6. **`finish_application`** with what the page said:
   - A confirmation, or the message now shown in the conversation: `sent`.
   - The form complained and is still open: fix the field and press again. That is the same attempt.
   - You stopped before pressing send: `not_sent`.
   - You pressed send and cannot tell: `unclear`. Never press again, never reload the form to try once more.
   - The site shows an older message to them: `already_contacted`.

Leave a few seconds between listings. If the same site fails twice in a row for the same reason, stop using it and `add_note`.

**Done when** the send queue is empty or everything left in it is covered by a note, and no listing is left claimed.
