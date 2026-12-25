---
description: How to contact a landlord on a site without its own playbook, including housing companies and cooperatives. Load before sending there.
---

# Any other site

- Look for "Kontakt", "Anfrage", "Nachricht", "Exposé anfordern", "Bewerben" or "Interesse bekunden".
- If the only way is an email address or a phone number: `finish_application` with `needs_person` and the address or number.
- If an account has to be created first: `needs_person`: "please register once on <site>".
- Housing companies often use long forms (household, income, WBS). Fill in what `renter` and `answers` hold and use `ask_human` for required gaps. It pays off: the answers are reused on every later form.
- A box that must be ticked to send (privacy notice) may be ticked. Declarations about the person ("I have no debts", "I accept the tenancy conditions") may not: `ask_human`.
