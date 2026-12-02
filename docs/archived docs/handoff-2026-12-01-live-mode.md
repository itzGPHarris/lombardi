# Handoff, December 1, 2026: live mode is next

*Written at the end of the December 1 session so the next claude.ai session and the next Claude Code session start from the same picture.*

## What changed

Greg reviewed "MVP beta: architecture and the person to lead it" and decided that the search for the engineer will likely take longer than planned. He moved a live mode ahead of the other three households, so the team can learn how MVP behaves with real accounts, a database and a live coach while that search goes on. Live mode sits beside the scripted demo, is switched on from the debug menu, and is never presented. It is a spike that the technical lead may keep or discard, so each stage records what it finds in the issues file.

Greg also decided that there is only one alpha, built in stages. Charlotte's demo week is Stages 1 to 7 and their follow-ups, live mode is its own group of stages, and the weekend Charlotte is away is the weekend stage (C90).

## Where the documents stand

Spec 0.59 adds §21, Live mode, with what it covers, the data model for the spike, eight standing decisions, three open conditions and what stays out, and F41 in Appendix B. §15, §17 and §18 follow. Fixtures 3.58 writes the debug menu's live mode words in section 4, "Demo controls", where the choice now reads "Scripted demo · Live mode", and Appendix B item 158 records the decision. The issues file gains B1 to B7 and C90, and C17's Fix notes the new order. The backlog puts "Next: live mode" ahead of editing in the demo, the weekend stage and the other three households. The stage prompts hold Greg's B1 checklist and a prompt for each of the six live mode stages, and the review prompt covers live mode's risks. AGENTS.md gains a "Live mode" section, CLAUDE.md and `.claude/settings.json` keep `.env` out of the build agent's reach, and README explains how to run live mode.

Everything is committed on the branch live-mode-docs, which starts from c89-standalone-top, so PR #38 merges first.

## What is open, and whose it is

| Item | Owner | What it needs |
| ----- | ----- | ----- |
| B1, first part | Greg | Merge PR #38 and live-mode-docs, create the Supabase project, and set its keys in Netlify and `.env`, as the checklist in `docs/stage-prompts.md` says. |
| B2, C90 | Claude Code | Live mode stage 1, from its prompt, once B1's first part is done. |
| B3 to B7 | Claude Code, with Greg's keys | One stage each, in order. B1's later parts come before stages 2, 4, 5 and 6. |
| §21 open conditions | Greg | Confirm the providers, the coach's model and its daily cost limit, choose the maps service when B7 starts, and decide whether Heather gets a test account. |
| C17 | Claude, in claude.ai | The other three households, now after live mode. |
| C60, T92, A14, S10, Y20, C58 | As in the November 23 handoff | Unchanged. |

The claude.ai project's instructions still describe C17 as the next documents workstream and use the names Alpha 1 and Alpha 2. `claude/where-the-work-stands-2026-12-01.md` in the project holds the corrected "Where the work stands" for Greg to paste into the project's settings.
