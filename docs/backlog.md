# Most Valuable Parent (Lombardi): backlog

*Build order only. Updated as builds land, with no version ritual and no changelog.*

This file holds IDs and sequence. Nothing else.

- Every line references an existing ID in `docs/issues.csv`, a numbered section of `docs/spec.md` (§), or Appendix B of the spec (F). Nothing enters here without one of those first.
- Issue prefixes follow the spec's sections: **C** cleanup and documents, **O** onboarding (§3), **T** Today (§5), **K** Coach (§6), **A** capture (§7), **G** game plan and the plan model (§4, §8), **S** requests (§9), **M** Team (§10), **L** Kids and school cards (§11), **R** MVP Editorial (§12), **U** Settings (§13), **V** coach voice (§14), **W** wireframes, **X** demo controls (§15), **D** data and seed files (§16), **Y** the playbook (§20), **P** the Figma prototype's wiring, **B** live mode (§21). Coach uses K and Team uses M so neither collides with C or T. An **F** always means the roadmap.
- A § line means building that section of the spec for the first time. Once the prototype exists, new work enters as an issue or an F-number instead.
- No status. Status lives in `docs/issues.csv`. When a row goes FIXED or CLOSED, delete its line here.
- No descriptions. If a line needs explaining, the explanation belongs in the issues.csv Fix column, the spec section or the Appendix B row.
- Order inside each numbered step and each stage is meaningful. Order inside the other buckets is not.
- There is one alpha, built in stages (issue C90). Charlotte's demo week is Stages 1 to 7 and their follow-ups, live mode is its own group of stages, and the weekend Charlotte is away is the weekend stage.
- The build is Charlotte's household end to end. The other three households enter the build only when C17 lands for each of them.

---

## Before the alpha, still open

*The demo week was built without waiting on these, and they still stand as documents and frames work. Greg set this order on November 20, 2026. Each step's output is the next step's input: decisions come before words so nothing is written twice, and words come before frames because the fixtures win. Step 1, consolidating the documents, is done.*

### Step 2: Greg's decisions, in one sitting

*Greg decided every item on November 20, 2026. What is left:*

1. C60: Claude checks the stale rows and brings Greg one list to approve

### Step 3: The missing words, in one fixtures pass

1. P4: the Day 0 tabs
2. T63, O21: C-09 and the wireframe-only Today boards leading with a pass, and the 0b confirmation
3. A12: C-03a, capture on Today
4. K2: the coach's options wherever a problem still lacks them
5. R13: the conference article's screen, with its title over placeholder lines
6. O37: the calendar's error states

### Step 4: Heather's batch, alongside steps 5 and 6

1. C21, O3, C22: the tab names, the onboarding order and how the calendar connection is described
2. K1: Charlotte's coach lines and the C-08 and C-08b answers
3. O17: the plan screen's words
4. R15: who writes the two approved articles
5. O35, O36: the new onboarding wording in fixtures Appendix B items 155 and 156
6. B19: the web page's line for a request link that no longer opens

### Step 5: The missing frames

1. P4: the Day 0 tab frames
2. T63, O21: C-09, the wireframe-only Today boards and the 0b confirmation
3. R13: the conference article frame
4. G46, C62: the frames that still show words fixtures 3.46 changed, and every phone number with its area code
5. T61: the anytime task's item page
6. P3, P11: For You as an overlay on 0c set to Bottom center, and the Cedar Grove card as a 956 px page
7. P8, P12, P13: the jump screen opened by the M key and from Settings, Skip for now off 0w, and the three stranded frames archived
8. Greg's review: check the boards on "Design - lombardi · post-review" against `docs/screen-map.md`, and mark each one Ready for dev

### Step 6: Get the repository ready

1. C58: the wireframes into `docs/wireframes/`, or frames for the screens that have none

## Alongside, not blocking the alpha

*Figma library and prototype work. It makes the Figma file tidy for the engineer and the Figma prototype complete for Heather, and the code build does not wait on it.*

- C51, C55, C30, O18, C33: the library's remaining states and components, the onboarding components, the October photo and the Voice style
- O38, O39: a list row with a source line, a scrim variable, a neutral button for staged system sheets and the tag choice chip's variants
- P5, P6, P7, P10: the Figma prototype's remaining substitutions and dead ends

## Confirm and close

*Rows that look done or replaced by the post-review page and later fixtures. Greg confirms them under C60, and each leaves this list as it is closed or rewritten.*

X3, D3, T27, O9, T8, T32, T36, T37, T38, T39, T40, T43, T44, T45, T46, T47, T48, T49, T50, T51, G27, G33, G35, G37, G38, G40, G41, G42, G43, A10, C31, C39, M8, L4, K6, R14, O19, O20, W1, W6, W7, W8, W9

## Stages 1 to 7: Charlotte's demo week

*Built in seven stages and their follow-ups, and live on Netlify since November 23, 2026. The stage prompts in `docs/stage-prompts.md` keep the order it was built in. IDs its stages carried that are still open in `docs/issues.csv` are under "Confirm and close" for C60. O46, the draft's Keep, Change and Skip, landed on November 24, 2026.*

## Next: live mode

*Greg made live mode the next work on December 1, 2026, ahead of editing in the demo, the weekend stage and the other three households, so the team learns how MVP behaves with real accounts, a database and a live coach while the search for the engineer goes on. Each line is one stage with its own prompt. B1 is Greg's, and the build waits on its first part only.*

1. B1: Greg creates the Supabase project and sets its keys, and creates the other accounts as their stages come up
2. B2, C90: the data interface and the database, with the two code comments C90 names
3. B3: test accounts and permissions
4. B14: password sign-in, so the deploy preview and a phone can sign in (live mode stage 2b)
5. B4: live requests between two devices
6. B5, B9, B19, B20: the live coach, its items laid over the plan, the expired link's line and the coach card for an unscripted decline
7. B6: a test Google Calendar, read-only
8. B7: drive times

## Editing in the demo

*Greg set this stage on November 24, 2026, after playing the Stage 7 build on his phone. The F39 line waits for its spec section.*

1. F39, L7, L8, U5: editing a child, a school and Settings, and adding a child

## The weekend stage: the weekend Charlotte is away

1. §20, F37: C-10 to C-13 and C-15, with Edward's side through View as

## The other three households

*Greg moved these forward on November 23, 2026, so each household's nuances are captured in the fixtures before more of Charlotte's detail is polished, and put live mode ahead of them on December 1, 2026. Each household gets its own town, its own fixtures section and its own seed, and builds once its fixtures are written.*

1. C17: rewrite Calypso's, Alexandra and Ben's, and Marcus's weeks in the fixtures, each in its own invented town

## Blocked

*Waiting on an answer or on other work, not on a build slot.*

- R10: a staff writer for six articles, once C17 gives each household its week
- C79: each household's seed loaded on its own, once a second household's seed is in the build
- A18: the food-drive flyer photo for C-03a, once Greg has it

## Parked

*Everything else with an ID. Unordered. Not scheduled.*

F1, F3, F4, F5, F6, F7, F8, F9, F10, F12, F13, F14, F15, F16, F17, F18, F19, F20, F27, F29, F31, F32, F33, F34, F36
A1, A7, A8, G5, Y8, Y18, K3, L1, L2, M2, O15, R4, R5, R6, R7, R9, R11

## Standing, not scheduled

*Recorded so they aren't mistaken for backlog items.*

- C2: closes when C17 closes
