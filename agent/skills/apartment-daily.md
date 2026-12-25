---
description: The daily run. Search every site, read what passed the filters, judge it, send the messages that may go out, look for replies, write the report. Use for the scheduled run and for "search now".
---

# Daily run

Usually nobody is watching. Never stop for a question: a fact only the person knows goes through `ask_human`, everything else worth telling them through `add_note`.

One failure is not the run. A site with a bot check, an ad that does not load, a tool that refuses: note it and go on with the next step. Do not retry a site that reported a problem.

1. **Orient.** `apartment_context`. No workspace, or `health.can_search` false: `add_note` with what `health.todo` says, `write_report`, stop. Anything in `now_unclear` is on the dashboard already.
2. **Search.** `scan_site` for every site with `search: true`, one after another.
3. **Read.** `read_listings` until `left` is 0, nothing was read, or you have read `policy.limits.ads_read_per_run` ads.
4. **Judge.** Follow `apartment-judge` for everything in `list_queue` stage `judge`.
5. **Send.** If `health.can_send` is true, follow `apartment-apply` for everything in `list_queue` stage `send`. An empty list in `approve` mode is normal.
6. **Replies.** Follow `apartment-replies` if anything is in stage `contacted`.
7. **Report.** `write_report`. Finish with its headline and what waits for the person.

**Done when** `write_report` has run and every queue is empty or was cut short by something you noted.
