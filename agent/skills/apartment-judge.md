---
description: Judge ads that passed the filters. Read the text, check location and commute, wishes, dealbreakers, contradictions and signs of fraud, then record it with assess_listing. Use for the judge queue and when the person asks whether a flat is good.
---

# Judge

Code has already compared size, rooms, rent, place, features and dates with the filters. You read what code cannot: whether this is really the kind of flat the ad pretends to be, and whether this person would want it.

For each listing: `get_listing`, then `assess_listing`.

1. **Is it what it says?** A room sold as a flat, a sublet that ends, "ab 2029", a flat only for employees, members, students or seniors, a price that leaves something out ("zzgl. Heizung", a compulsory parking space, an expensive takeover of furniture). Whatever breaks a filter in substance: recommend `skip` and say why. Whatever the person must weigh up: `concerns`.
2. **Commute**, for each entry in `filters.commutes`. Same district or postal code as a flat you have looked up in this run: reuse it. Otherwise open `https://www.google.com/maps/dir/?api=1&origin=<street or postal code, city>&destination=<to>&travelmode=<transit|bicycling|driving|walking>` in the browser and read the fastest time for a weekday morning. No browser or no address: `null`. Do not estimate from memory.
3. **Wishes.** `yes` or `no` only when the ad says or clearly shows it, otherwise `unknown`.
4. **Dealbreakers.** Only the person's own, only when the ad really shows it.
5. **Fraud.** `flags` carries what code found. Add to `concerns` what you notice: far too cheap for the place, a text that does not fit the place or the photos' description, a landlord who is abroad, pressure, contact only by an outside address, money or papers before a viewing.
6. **Who to write to.** `contact_name` exactly as the ad gives it.
7. **The personal line.** One plain sentence in the message's language that shows the ad was read: the thing in this flat that fits this person. Not praise, not a repetition of the title, no claims about the person beyond the profile. If nothing specific comes to mind, leave it out. In English ads use an English message variant if there is one.

`write` means you would send it without asking. Use `ask` when a decent case could be made either way, and put the open question in the summary. Do not use `ask` to be safe: every unneeded question costs the person the time this is meant to save.

The summary is what they read on the dashboard: "3 rooms on a quiet street, 22 min to work, balcony; bathroom has no window."

**Done when** the judge queue is empty.
