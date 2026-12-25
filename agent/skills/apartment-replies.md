---
description: Look into the message inboxes of the sites for answers from landlords and record them. Reads only, never answers. Use in the daily run and when the person asks whether anyone replied.
---

# Replies

1. `list_queue` stage `contacted` gives the flats with a message out. Group them by site.
2. For each such site open its inbox (the site's skill has the address). Logged out or bot check: `add_note`, next site.
3. Match conversations to listings by the ad's title or number. Open only those with something new from the landlord.
4. `record_reply` with what they wrote and what they want, dates and times word for word. `viewing` when a viewing is offered or confirmed, `rejected` when the flat is gone.
5. Watch for fraud: money before a viewing, keys by post, moving to another platform, ID copies. Say so at the start of the summary: "Looks like a scam: ...".
6. Conversations with landlords the history does not know were started by the person. Leave them alone.

You do not answer, accept appointments, archive or delete anything.

**Done when** every site with contacted flats was looked at or has a note.
