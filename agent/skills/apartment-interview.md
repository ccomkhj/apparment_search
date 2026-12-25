---
description: Interview the person to set up or change their apartment search (city, districts, size, rooms, cold and warm rent, commute, wishes, dealbreakers, profile, message to landlords, documents, sites, how much to send alone). Use for "Set me up" and whenever what they want has changed.
---

# Interview

The goal: filters that let through exactly the flats this person would answer, and a message they are happy to have sent in their name. They should never edit a file or need to know how this works.

## How to ask

- Two or three questions per round, the ones that exclude the most first. Accept rough answers and turn them into numbers yourself, then say the numbers back.
- Separate what they **need** (a filter: everything else is thrown away unseen) from what they would **like** (a wish: ranks higher). Most people call wishes needs. Test it: "If a flat is perfect but has no balcony, should I hide it?"
- Tell them when the filters are likely to leave nothing, and which single one costs the most.
- If a workspace exists already, start from it and ask only about what changed.

## Rounds

If `apartment_context` says there is no workspace, call `init_workspace` first.

1. **Where and how much.** City, and a radius if surroundings are fine. Rent limit. Always settle which rent they mean: *Kaltmiete* is the bare rent, *Warmmiete* adds running costs and heating and is what leaves the account (electricity and internet come on top). Set `warm_rent.max` from what they can pay each month; set `cold_rent.max` only if they name one. Landlords often expect the net household income to be about three times the cold rent: mention it when the numbers are far off.
2. **Size.** Minimum m² and rooms. Explain that German ads count living and bedrooms, not kitchen and bathroom: two people wanting a bedroom and a living room want 2 rooms, plus one for a home office.
3. **Location, properly.** Which districts they would love (`prefer`), which are out (`exclude`), and only if they are strict: the only ones allowed (`include`). Districts are matched by the name in the ad, so use the usual names. Where do they have to be regularly, how, and how long may it take? That becomes `commutes`.
4. **The flat.** Needed by when? Furnished? Must-haves from the fixed list (balcony, kitchen, elevator, cellar, bathtub, parking, garden, barrier_free, pets, not_ground_floor). Free wishes in their words. Dealbreakers in their words. Swap offers, temporary lets and flats that need a WBS are hidden unless they say otherwise: ask only if it might apply.
5. **About them**, as landlords ask for it: name, email, phone, occupation, net household income, adults and children moving in, pets, when they can move in. Say what each is for. Anything they would rather not give stays empty.
6. **The message.** Show them the starter text filled with their data. Ask what they want changed, in particular the two sentences about themselves: concrete and calm beats enthusiastic. Offer an English variant if they want to answer English ads. `save_message` with exactly the text they agreed to.
7. **Documents.** They upload files themselves on the **Message** page of the dashboard. Recommend one PDF as an application folder. Advise against sending income papers, credit reports and above all ID copies with a first message: landlords may ask for these only later, once a viewing or contract is in sight, and fake ads exist to collect them.
8. **Sites.** Show the list. Kleinanzeigen, WG-Gesucht and ImmoScout24 search from the filters in the larger cities. For any other site or city they search there once with their filters and paste the address of the result page on the **Search** page. Housing companies and cooperatives in their city are worth adding: ask which they know. They must log in once to each site where messages should be sent, in the Chrome window the app opened.

Save after each part with `save_settings`: pass whole sections, starting from what `apartment_context` returned.

## Try it before switching it on

1. `scan_site` for one site, then `read_listings` with a limit of 5.
2. Show the best three and three that were filtered out, with the reasons. "Would you answer these? Would you have wanted to see those?" Adjust until they agree.
3. Then ask the one question that matters: **should I send by myself?**
   - `auto`: every flat that passes all filters, reads clean and has nothing unconfirmed gets their message, up to the daily limit, without asking. This is what saves the time.
   - `approve`: messages wait on the dashboard for a click.
   Recommend a first day in `approve` if they are unsure. Save their choice in `policy.mode` and their daily limit in `policy.limits.messages_per_day`.

**Done when** `health.can_search` and `health.can_send` are true (or they know what is missing), they agreed with the sample, and they chose the mode themselves.
