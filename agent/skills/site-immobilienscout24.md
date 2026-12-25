---
description: How contacting a landlord and the inbox work on ImmoScout24. Load before sending there or looking for replies.
---

# ImmoScout24

These notes were written without access to the logged-in site. The page in front of you wins.

- **Bot check:** a page asking to prove you are not a robot is common here. Stop and `add_note`; the person solves it in the agent's Chrome.
- **Contact:** "Nachricht" or "Anbieter kontaktieren" on the ad opens a form. Besides the message it asks for contact details and often for employment, income, household size, pets, move-in date and whether papers are available. Fill in from `renter` and `answers`; what is required and unknown goes to `ask_human`.
- **Paid membership (MieterPlus, Suchen+):** some ads can only be contacted by members. Close, `finish_application` with `needs_person` and quote the notice.
- **Profile sharing:** the site offers to send its own applicant profile. Leave it off unless it is required.
- **Confirmation:** a page or banner saying that the message was sent.
- **Inbox:** the "Nachrichten" entry in the account menu.
