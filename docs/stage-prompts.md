# Most Valuable Parent (Lombardi): stage prompts

*The alpha, built in stages. Fixtures 3.58, spec 0.59. Written November 20, 2026, with motion added November 21, 2026, the demo week's follow-ups November 23, 2026 and live mode December 1, 2026.*

This file holds one prompt for each stage of the alpha build, ready to paste into a fresh build agent session, together with the review prompt Greg runs before his own review of each stage and the prompt that restarts a stage that has stopped early. The build order lives in `docs/backlog.md`, and these prompts name its lines rather than copying them, so the backlog stays the only list. When a backlog line changes, the prompt that names it does not need to.

The prompts are written for any build agent. Each one relies on the agent having read `AGENTS.md`, which every agent loads first, so a prompt doesn't repeat the standing rules: copy only from the fixtures, every value from `src/tokens.css`, one backlog line per commit, `npm run check` before every commit, and an issue row for every gap. The build agent is Claude Code running Claude Opus 5.5 (issue C57), and the last section says how its features carry the steps below.

## How each stage runs

Every stage follows the same five steps, because Anthropic's guidance for agent builds rests on the same few habits: a fresh context for each piece of work, a plan before code when a change touches many files, a check the agent can run, and evidence rather than claims.

1. **Start a fresh session.** Each stage begins with a cleared session that has read `AGENTS.md` and nothing from the previous stage's conversation. Questions about the product go to the claude.ai project, never into a build session, because they fill the agent's context with things the stage doesn't need.
2. **Paste the stage prompt and review the plan.** Every prompt asks the agent to read what the stage needs and write a plan before it changes code. Greg checks the plan against the frames and the fixtures, which is the cheapest place to catch a misreading.
3. **Let the stage run to the end.** The agent works through every line of the stage, runs `npm run check` before each commit, and compares each screen with its frame.
4. **Run the review prompt in a second fresh session.** A reviewer that sees only the diff and the requirements catches gaps the builder can't see in its own work. Its findings go back to the build session to fix.
5. **Greg reviews from the evidence.** Each stage ends with the commands, their output, screenshots beside their frames and the issue rows added. Greg plays the stage on the dev server and decides whether the next stage starts.

If Greg has corrected the agent more than twice on the same problem, the session is cluttered with failed attempts. The faster route is to end it, start a fresh session with the stage prompt plus one paragraph saying what went wrong, and let it pick up from the last good commit.

## Before Stage 1

The prompts assume the "Before the alpha" steps in the backlog are done. Four of them matter directly to the first stage:

- **C59.** `src/tokens.css` is exported again from the library. Stage 1 builds every component on these values, so an out-of-date export would put the wrong values into every later stage.
- **C61.** Done on November 20, 2026. The October code is in `archive/`, and the tooling stays in place: `package.json` and its scripts, the voice check, the schema validator, the lint and voice check tests, `netlify.toml`, `src/tokens.css` and the Icon component. `src/main.jsx` renders an empty root until Stage 1 replaces it.
- **C58.** The wireframes are in `docs/wireframes/`, because the screen map names them as the fallback for screens with no frame.
- **Step 5's review.** The boards on "Design - lombardi · post-review" are marked Ready for dev.

The October fixtures, schema and session tests checked the retired seed, so they moved to `archive/tests/` with it, and `npm run check` passes with the lint and voice check tests alone. Stage 2 writes the fixtures test (D3) and a schema test against the new seed, and Stage 1 adds tests for the demo calendar it builds.

---

## Stage 1: Scaffold

```text
This session builds Stage 1 of the alpha, the scaffold. Its three lines are under "Stage 1: Scaffold" in docs/backlog.md.

Read these before anything else:
- docs/spec.md sections 2 (Navigation), 15 (Demo controls), 17 (Technical stack) and 19 (Design tokens and platform constraints).
- docs/screen-map.md, the opening sections "How boards are named" and "How to read a frame", and the layout type column in each table.
- docs/story-fixtures.md section 2, the parts headed "Type" and "Color", and section 4, the part headed "Navigation".
- src/tokens.css as it stands, and the Icon component that C61 kept.

This stage draws no screen content. It builds the foundation every later stage sits on: the tokens and fonts, the Icon component, the eight layout shells, the tab bar and sidebar, the monogram and Back, the demo calendar and the switcher. The words it shows are the tab names and the switcher's labels, which come from fixtures section 4 and spec section 15.

The Icon component already exists and stays. Correct it to the naming in spec section 17 and the Figma Icons page rather than writing a new one. Never copy from archive/.

The demo calendar and the switcher need a household to read, and the seed is written in Stage 2. Build them against a minimal seed file for Charlotte that holds only the meta block from spec section 16, with meta.demoWeekStart, and the list of moment IDs and labels from spec section 15. Mark it in its first lines as a Stage 1 stub that Stage 2 replaces.

Before you change any code, write a plan and wait for my review of it. The plan should list the files you will create or change, say how each of the eight layout shells decides what stays fixed, what scrolls and what is anchored at the foot, and say how the demo calendar works out the day, the phase of the day and the date from meta.demoWeekStart without reading the device clock.

When each line is done, commit with npm run check && git commit. Render each layout shell at 440 x 956, then at 390 x 844, 768 x 1024, 1440 x 900 and 1920 x 1080, and compare the shells at 440 with the reference boards for each layout type named in the screen map. Fix the differences you can, and add a row to docs/issues.csv for each one you can't.

End the stage with the commands you ran and their output, a screenshot of each shell at each width beside its reference board, and the issue rows you added.
```

**Why this stage is shaped this way.** The layout shells are the decision every later screen inherits, so the plan review is the most valuable one in the whole build. The stub seed is the one place a prompt allows a file that isn't from the fixtures, and it is fenced so that Stage 2 replaces it rather than building on it.

---

## Stage 2: The seed

```text
This session builds Stage 2 of the alpha, the seed. Its four lines are under "Stage 2: The seed" in docs/backlog.md.

Read these before anything else:
- docs/spec.md sections 4 (The plan), 14 (Coach voice) and 16 (Data model).
- docs/story-fixtures.md section 2 for the rules the household follows, section 3 for Charlotte and Edward's household, including "Travel times" and every moment from C-00 to C-09, and Appendix A for the facts that were invented and why.
- The rows for D3 and T27 in docs/issues.csv.
- scripts/validate-schema.mjs, scripts/voicecheck.mjs and the tests in tests/.

This stage writes Charlotte's household as data, with no screens. Replace the Stage 1 stub with src/data/households/charlotte.json in the shape spec section 16 sets out, write the MVP Editorial articles her week uses into src/data/articles/, and write every interface string from fixtures section 4 into src/copy/. The October schema was retired under C61, so write the schema again from spec section 16 for the validator to check against, and write tests/schema.test.js to validate the seed and the articles against it.

Work one moment at a time, from C-00 to C-09, and run npm run check after each moment, so an error is found in the moment that caused it. Every word and every value comes from the fixtures word for word. Every time is a demo time relative to the demo week, and every date is worked out from meta.demoWeekStart rather than typed in. Where the fixtures leave a value out, add a row to docs/issues.csv and leave the value out. Never fill it in.

D3 writes a new tests/fixtures.test.js that walks every displayed string in the seed, the articles and the copy, and fails when one doesn't appear word for word in docs/story-fixtures.md. Values worked out from the demo calendar, such as dates, are excluded. T27 checks every run's leaving times against the rule in spec section 5: the next stop's due time, minus the drive, minus five minutes, rounded down to five minutes, and never before the stop it leaves is due. Write T27 as a test too.

Before you write any data, write a plan and wait for my review of it. The plan should show the top level of the seed with one moment filled in as an example, list the articles and copy files you will create, and say how the fixtures test tells a displayed string from an ID or a key.

Never edit a check to make it pass. If a test, the voice check or the schema seems wrong, leave it and add an issue row.

End the stage with the commands you ran and their output, a count of moments, plan items and strings checked against the fixtures, any leaving time that T27 changed or flagged, and the issue rows you added.
```

**Why this stage is shaped this way.** The seed is what every screen reads, so a wrong value here appears on every tab at every moment. Working one moment at a time keeps each error small, and D3 turns "copy only from the fixtures" from an instruction into a check that fails.

---

## Stage 3: Today

```text
This session builds Stage 3 of the alpha, Today. Its three lines are under "Stage 3: Today" in docs/backlog.md.

Read these before anything else:
- docs/spec.md section 5 (Today) in full, section 4 (The plan) for how owners, statuses and marks are drawn, and section 19 for which surface Today sits on and, under "Motion", the rows marked for Stage 3.
- docs/screen-map.md, the section "Today", and the frames it names for each moment.
- docs/story-fixtures.md section 2, "Today shows today", the Today part of each moment from C-01 to C-09 in section 3, and section 4, the part headed "Today".
- The rows for T36 and T72 in docs/issues.csv. T72 lists the moments whose Today words are not written yet. Build those states from what the fixtures do give, and log anything missing rather than writing it.

Today is home and the screen investors see most. It shows the current day only. The header and Now sit on paper at the top, and the coach card, Later today and MVP Editorial sit on a canvas sheet that rises over them when she scrolls, built with sticky positioning as spec section 5 "Scrolling" sets out, never by copying the frames' scroll layers. The pass is a tinted surface rather than a card, the coach card is the only card on Today, and every Today state comes from the seed written in Stage 2.

Build every Today state the screen map lists for C-01 to C-09, including the single-leg and trip passes, the status pill at each urgency, the checklist and how it folds, the coach card and its after-answer forms, Later today, MVP Editorial, the evening and the capture bar. Then build the Leave sheet with its line and backups, and the reminder sheet. Today changes one thing, when she leaves, so nothing on it edits a note, an owner or a day.

Before you change any code, write a plan and wait for my review of it. The plan should list the components you will build and which Today states each one appears in, and say how Today decides what Now shows at a given demo time, including the evening and the case where nothing timed is left today. It should also list each Motion row marked for Stage 3 and the component that carries it, and say when the pass swings in.

When each line is done, commit with npm run check && git commit. Render every Today state at 440 x 956 beside its frame, list the differences and fix them, then check 390, 768 and 1440. A difference you can't fix goes in docs/issues.csv with the frame ID.

Build the rows of the Motion table in spec section 19 marked for this stage, using only the motion tokens in src/tokens.css, and nothing that the table does not list. The sheet shell from Stage 1 gains its slide, and its raw 0.2s transition becomes tokens. Replace the blanket reduced-motion rule in src/styles/global.css with the reduced form each row gives, because fades keep their timing under reduced motion.

End the stage with the commands you ran and their output, a screenshot of every Today state beside its frame, a list of each motion this stage built, with the dev link and the tap that shows it in the running app and what it does with reduced motion turned on, and the issue rows you added.
```

**Why this stage is shaped this way.** Today comes before onboarding because onboarding ends on her first board, which is a Today screen, and because Today carries the most components the other tabs reuse. The prompt states the two Today rules agents most often break, the rising sheet and the single thing Today changes, because both come from the spec rather than from anything visible in a single frame.

---

## Stage 4: Onboarding

```text
This session builds Stage 4 of the alpha, onboarding. Its two lines are under "Stage 4: Onboarding" in docs/backlog.md.

Read these before anything else:
- docs/spec.md section 3 (Onboarding) in full.
- docs/screen-map.md, the section "Onboarding, C-00", and the wireframe named for failure and waiting states under "Screens with no frame".
- docs/story-fixtures.md section 2, "Onboarding", the moment C-00 in section 3, and section 4, the part headed "Onboarding".
- The rows for O9, T8, O22, O24, T84 and D9 in docs/issues.csv.
- docs/story-fixtures.md Appendix C, version 3.49, for what the first line brings into the seed.

The first line brings the seed up to fixtures 3.49, which wrote the words Stages 2 and 3 found missing. Write each new state from the fixtures word for word, as Stage 2 did, and the fixtures test checks it. Take the exemption for src/copy/demo.js out of tests/fixtures.test.js, because fixtures section 4 now has a Demo controls table. Commit this line before any onboarding code.

Onboarding is C-00, Charlotte's first night, from the splash (0s) to the coach's introduction (0j), and then her first board from 0i-a to 0i-h. Value comes before the account: she gives her first name and her children's names and birth months, makes her first capture, sees her first draft, and only then creates the account, connects her calendar and answers the two setup screens. Every capture result, draft and coach line in onboarding is prepared data from the seed. Nothing calls a network or a model.

The coach's lines in onboarding are set in the Voice style, which is Inter, and Fraunces sets only the headlines. Frames taller than 956 px are tall because their content scrolls, so build each one as a single scrolling screen in its layout type's shell. The combined 0g screen and the retirement of 0h follow O22 and O24.

Before you change any code, write a plan and wait for my review of it. The plan should list the seed changes for the first line, then every onboarding screen in order with its frame ID and layout type, say how each screen moves to the next, and say how the demo returns to C-00 from the switcher with a clean state.

When each line is done, commit with npm run check && git commit. Play C-00 from the splash to her first board, render every screen at 440 beside its frame, list the differences and fix them, then check 390, 768 and 1440. A difference you can't fix goes in docs/issues.csv with the frame ID.

Build the rows of the Motion table in spec section 19 marked for this stage, using only the motion tokens in src/tokens.css, and nothing that the table does not list. The steam stars are one component, because Alpha 2 reuses them on Ruth's web page.

End the stage with the commands you ran and their output, a screenshot of every onboarding screen beside its frame, a list of each motion this stage built, with the dev link and the tap that shows it in the running app and what it does with reduced motion turned on, and the issue rows you added.
```

**Why this stage is shaped this way.** Onboarding is one long, ordered sequence, so the plan asks for the whole order before any code. The type rule is stated outright because onboarding is the screen with the most Fraunces on it, and an agent can easily carry the headlines' serif into the coach's lines below them.

---

## Stage 5: The other tabs, at every moment

```text
This session builds Stage 5 of the alpha, the other tabs at every moment. Its seven lines are under "Stage 5: The other tabs, at every moment" in docs/backlog.md.

Read these before anything else, a section at a time as you reach each line rather than all at once:
- docs/spec.md sections 6 (Coach), 8 (Game plan), 10 (Team), 11 (Kids and school cards), 12 (MVP Editorial) and 13 (Settings), with section 2 for each screen's layout type.
- docs/screen-map.md, the sections "Coach", "Game plan", "Team", "Kids and MVP Editorial", "Added October 18, 2026" and "Added November 19, 2026", and the frames each names.
- docs/story-fixtures.md section 2, "Every tab at every moment", "The game plan holds the week" and "The Kids tab and school cards", section 3's "The Kids tab", "The Team tab", "Settings", "The week in the game plan" and "Item pages in the demo", and the matching parts of section 4.
- The rows for G33, P4, D13, O30, O32 and O29 in docs/issues.csv.

C-00 counts as a moment here: fixtures C-00, "The other tabs on her first night", writes Coach, the game plan, Team and Kids as they stand after her first board, and the seed holds them since Stage 4. Friday's carpool is one row in the game plan, "Carpool to Cedar Grove Elementary, then Westview Kindergarten", although the seed holds a stop item for each child for the trip pass (D13). Propose in your plan how the game plan draws it as one row, and don't change the fixtures test to do it without my approval. Line 7 is three small follow-ups from Stage 4: Back on every onboarding and setup screen after 0w, even where the frame draws none; the coach's introduction built from the sentences that apply to her path, as fixtures C-00 "If she skipped a step" writes them; and the steam stars' colour from the new brand-star token in src/tokens.css.

Every tab must show the right state at every moment from C-00 to C-09, because the presenter can jump to any moment from the switcher and open any tab. This stage builds each tab's screens and reads their state from the seed. It doesn't build what she does on them, such as adding or moving an item, sending a request or posting in a group, which is Stage 6.

Work through the lines in order. For each line, read its spec section and screen map entries, build the screens, and play every moment from C-00 to C-09 on that tab before you commit. Keep the components Stage 3 built and reuse them. If a tab needs a variant of one, extend the component rather than writing a second.

Before you change any code, write a plan and wait for my review of it. The plan should list every screen in the stage with its frame ID and layout type, the Stage 3 components each one reuses, and the new components it needs.

When each line is done, commit with npm run check && git commit. Render each screen at 440 beside its frame, list the differences and fix them, then check 390, 768 and 1440. The game plan opens into seven columns at desktop width, and the other tabs keep their phone layout in a centered column. A difference you can't fix goes in docs/issues.csv with the frame ID.

Build the rows of the Motion table in spec section 19 marked for this stage, using only the motion tokens in src/tokens.css, and nothing that the table does not list.

End the stage with the commands you ran and their output, a screenshot of every screen beside its frame, a note of any tab and moment that shows no state in the seed, a list of each motion this stage built, with the dev link and the tap that shows it in the running app and what it does with reduced motion turned on, and the issue rows you added.
```

**Why this stage is shaped this way.** This is the largest stage, with six tabs and ten moments each, so the prompt asks the agent to read one spec section at a time rather than loading all six at the start. If the session slows down or starts losing earlier instructions partway through, Greg can split it into two sessions after line 3, with one review at the end. That departs from "one run per stage" in the backlog, so it is Greg's call when he sees it happen.

---

## Stage 6: What she does

```text
This session builds Stage 6 of the alpha, what she does. Its eight lines are under "Stage 6: What she does" in docs/backlog.md.

Read these before anything else, a section at a time as you reach each line:
- docs/spec.md sections 7 (Capture), 9 (Requests), 8 (Game plan), 10 (Team), 6 (Coach) and 5 (Today), and Appendix B for F35.
- docs/screen-map.md, the section "The recipient's side, through View as", and the frames each line's moments name.
- docs/story-fixtures.md section 2, "How things get into MVP", "Her calendar", "What the coach adds for her", "How a request reaches someone" and "Nothing is ever settled", and in section 3 the moments each line names: C-02, C-03a, C-04, C-04b, C-05, C-05c, C-06, C-06b, C-06c, C-08, C-08b and C-09.
- The rows for G52, M12, G51 and A12 in docs/issues.csv.

Line 1 is a small layout change carried over from Stage 5. Between 768 and 1279 the game plan keeps its agenda in the centered column, as Coach, Team and Kids do, and it opens into seven columns from 1280 (G52). Two decisions from the Stage 5 review also bear on this stage. A day in the game plan opens by itself only for a "can't" or a conflict, so a day that gains one during a step opens, and a day that only needs an owner keeps its dot (spec section 8, G51). The composer opened from a person page reads "To:" and that person, as the fixtures write it, rather than the whole list with one person ticked (M12).

This stage makes the demo play. Each scripted step moves the household from one state to the next exactly as the fixtures describe: the staged share sequence and her calendar's conflicts, requests and their answers with the recipient's side through View as, working the game plan, the group post and the chats, the coach's answers, capture on Today, and the Sunday look-ahead. Every result is prepared data. A step that the fixtures don't script is not built, and the fixtures' branches such as "If Min-jung says no" are built only where spec section 15 lists them as moments.

Four rules matter more here than anywhere else. Nothing is sent without her tapping Send or handing a draft to another app herself. MVP never writes to her calendar. Nothing is shown as settled. The coach never reads a chat or a group post.

Before you change any code, write a plan and wait for my review of it. The plan should list each scripted step in order with the moment it starts in, the state it changes, and the moment it leads to, and say how a step that sends a request differs from one that can be undone.

When each line is done, commit with npm run check && git commit. Play every moment the line names from start to finish, render each new state at 440 beside its frame, and fix the differences. A difference you can't fix goes in docs/issues.csv with the frame ID.

Build the rows of the Motion table in spec section 19 marked for this stage, using only the motion tokens in src/tokens.css, and nothing that the table does not list.

End the stage with the commands you ran and their output, a recording or a sequence of screenshots of each scripted step, a list of each motion this stage built, with the dev link and the tap that shows it in the running app and what it does with reduced motion turned on, and the issue rows you added.
```

**Why this stage is shaped this way.** Interactions are where an agent is most tempted to add behavior nobody asked for, so the prompt fences the stage to the steps the fixtures script and restates the four rules that protect trust. The plan is a list of state changes, which Greg can check against the fixtures quickly.

---

## Stage 7: Fidelity and deploy

```text
This session builds Stage 7 of the alpha, fidelity and deploy. Its five lines are under "Stage 7: Fidelity and deploy" in docs/backlog.md.

Read these before anything else:
- docs/screen-map.md in full.
- docs/spec.md sections 2 and 19 for the three sizes and the rules that apply across screens.
- AGENTS.md, "Rules that must never be broken".
- The issue rows added during Stages 1 to 6.

This stage changes no behavior. It compares every screen in the alpha with its frame and puts the result on Netlify.

For the first line, render every screen the screen map lists for C-00 to C-09 at 440 x 956 beside its frame and fix the differences. Then check every screen at 390 x 844, 768 x 1024, 1440 x 900 and 1920 x 1080. At each size, check the rules that apply everywhere: no pure white or black, no uppercase labels, no decorative gradients or 2px strokes, every time with am or pm, every phone number with its area code, every place by its full name, and the wordmark as "Most Valuable Parent". Check every row of the Motion table in spec section 19 at 440 x 956, with and without reduced motion, and confirm that nothing else moves. Log what is left in docs/issues.csv with the frame ID and the size.

For the second line, set Settings in the type spec section 13 gives it, with card headings in Subtitle, rows in Body and links in Body strong, rather than the frame's type, because the frame was drawn before the type scale (C78). This is the one place where the spec's type wins over a frame's.

For the third line, add the two notification lines fixtures 3.52 writes, Edward's chat message in C-05c and Min-jung's answer in C-06, to their arrival steps in src/demo/steps.js (A15).

For the fourth line, make MVP open full screen when it is added to a phone's Home Screen, as the Fix column of C81 sets out: a web app manifest with display set to standalone, the Apple web app meta tags, and the tab bar and anchored feet padded with the safe-area insets. The app's name is "Most Valuable Parent", never "MVP" alone. Use only the app icons Greg exports from Figma into public/. If they are not there, build everything else, leave the icon entries out, and say so in the report, because nothing in the product is drawn or generated by the build agent. Check it at 390 x 844 and 440 x 956 with the safe areas simulated.

For the fifth line, prepare the deploy and stop before it goes out. The prototype deploys from main, so pushing to main publishes it. Show me the branch, the commits that will go out and the result of npm run check, and push only when I confirm.

Before you change any code, write a plan and wait for my review of it. The plan should list every screen and size you will check, in the order you will check them.

End the stage with the commands you ran and their output, a table of every screen with its result at each size, the deploy URL once I have confirmed the push, and the issue rows you added.
```

**Why this stage is shaped this way.** The deploy publishes to a shared address, so the prompt makes it the one step that waits for Greg's confirmation rather than one the agent takes itself. The cross-screen rules are listed because they are easy to check at the end and easy to miss screen by screen.

---

## The demo week's follow-ups

These lines change screens that Stages 1 to 7 already built, so they run as one session after Stage 7, against frames and library components Greg updated on November 23, 2026.

```text
This session builds the demo week's follow-ups. Their lines were under "Alpha 1 follow-ups" in docs/backlog.md. S14 is already built and merged, so start at line 2.

Read these before anything else:
- docs/spec.md section 5, "The Leave sheet" and standing decision 26, and section 19, the Motion table's Thinking dots row.
- The issue rows O26, O27, T91, T92, T75, K10 and C83 in docs/issues.csv.
- docs/screen-map.md for the Leave sheet frames (2853:13934, 2955:12152, 2853:13958, 2853:14046, 2853:14094, 2853:14265), 0s (2853:12205), 0r (2853:11922) and 0t (2853:11947).
- In mvp-design-library: RouteStation (258:666), StopMarker (355:1192), ThinkingDots (397:1936), Button's Primary Disabled variant (216:227), VoiceNote (226:392), OptionCard (226:413), and the Icons page (147:163) for icon/home, icon/school, icon/play, icon/radio-on and icon/radio-off.

For line 2 (O26), draw the splash's tagline beneath the wordmark in the words fixtures 3.53 section 4 gives.

For line 3 (O27), the thinking screens show one set of cerulean dots under the headline. Each dot brightens from 40% to full opacity in turn, a third of a 1.2 second loop apart, as the Motion row says, using only the motion tokens. With reduced motion on, do what the Motion row says for reduced motion.

For line 4 (T91 and T75), add home and school to Icon.jsx and to the list in tests/icon.test.js. Draw StopMarker from the library: a 20 px circle holding the home glyph, the school glyph or a dot, chosen from the place's kind in the seed, with a dot for any place that is neither home nor a school. Current is the cerulean circle with the glyph in ink/on-accent, Ahead is the glyph in ink/primary and Behind is in ink/muted. The trip timetable keeps its states. On the Leave sheet, replace the dot on the rail with StopMarker: the place she leaves next is Current, places behind her are Behind and the rest are Ahead, as standing decision 26 sets out. The Leave sheet frames follow this rule, with Brightwater Family Therapy, Willow Yoga and Northside Pediatrics marked as Other. Then lay out an open station as RouteStation's Editing variants do: the leave row spans the station with a hairline beneath it, "Leave at" on the left, the time in the tinted picker on the right, and "5 min earlier" and "5 min later" stacked beneath the picker at its width as Outlined buttons. Keep every word the build already shows, because the words come from the fixtures, not the library's sample text.

For line 5 (K10), swap the CSS drawings of the voice note's play button and the option card's radio for Icon with play, radio-on and radio-off, at the sizes the library draws them, and add the three names to tests/icon.test.js.

For line 6 (C83), style Button's disabled state from --interactive-disabled at full opacity, as the library's Primary Disabled variant draws it, so the empty forms' Add a school, Add and Create group buttons stop looking tappable.

Before you change any code, write a plan and wait for my review of it. The plan should list each line with the files it touches and the frame or library component you will compare it with.

When each line is done, commit with npm run check && git commit. Render each changed screen at 440 beside its frame, including C-03b's Leave sheet with Home's time open and C-06b's Leave sheet, and fix the differences. A difference you can't fix goes in docs/issues.csv with the frame ID.

End the session with the commands you ran and their output, screenshots beside their frames, and the issue rows you changed or added.
```

**Why this session is shaped this way.** Every line touches a screen the demo week already ships, so the prompt names the exact frames and library components to compare against. It also states the markers' rule outright, because the frames only came into line with it on November 23.

---

## The draft's Keep, Change and Skip

This stage was built and merged on November 24, 2026, and its prompt is kept as a record. F39 is now the stage "Editing in the demo" in the backlog, and its prompt is written once its spec section is.

Greg played the live build on his phone on November 24, 2026 and found onboarding far too long, and his QA log asked for edits the demo could not make. The switcher, the Home Screen label, the tab bar inset and the ten-screen onboarding (X6, C87, C86, O35, O36 and F40) are built and FIXED. The same afternoon Greg redrew the draft so that every coach suggestion on it can be kept, changed or skipped (O46), and the post-review frames 0c, 0c-c and 0c-d were redrawn in place. The F39 line waits for its section in the spec, so this prompt builds O46 only.

```text
This session builds the line "O46: Keep, Change and Skip on the draft" under "Before Alpha 2: shorter onboarding and editing in the demo", as the backlog then called it,. Do not start the line for F39, because F39 has no spec section yet.

Read these before anything else:
- docs/spec.md section 3 (Onboarding): the bullets "The first draft covers the rest of this week…" and "She keeps the plan at the end of the draft", the Email row of the field table, standing decisions 13 and 14, and Appendix A v0.58. Section 4 on the Suggested status.
- docs/story-fixtures.md: the moment C-00 from "Onboarding, as shown: the draft week" to the end of "keeping the plan, at the end of the draft", section 4 rows "Heading of the draft", "Editing the draft" and "Keeping the plan, at the end of the draft", Appendix B item 157, and Appendix C version 3.57.
- docs/screen-map.md rows 9, 9a and 9c, and the rows O46, O40, O41, O44 and O39 in docs/issues.csv.

The draft (0c) is headed "Mallory's plan: Oct. 6 to 9", with no coach paragraph. Each remaining school day is a card with its date, letter and meaning, such as "Tuesday, Oct. 6 · D" over "Motor skills". A day with reminders and back-to-school night, on a card of its own, are coach suggestions: each card carries the Suggested tag and ends with Keep, Change and Skip, in the Secondary, Outlined and Outlined button kinds, sharing the width. Wednesday has no reminders, so its card shows only the date and meaning and asks for nothing. On arrival the reminders show without Remove. Keep takes away the tag and replaces the buttons with "Kept", a check in muted ink, and Undo. Skip folds the card to its title over "Skipped", with Undo. Change on a day with reminders shows Remove on each reminder and "Add something else for Mallory", with Done in place of the three buttons, and removing a reminder raises the notice with Undo the build already has, such as "Library book is off Mallory's list for this Friday." Change on back-to-school night opens the capture conversation with the capture bar focused, as "Tell the MVP Coach what's wrong" does now, and O41 records that the suggestion is not in view yet. Continue keeps every card she didn't skip, and an untouched card enters the plan still Suggested, so the first board shows the same plan whether she kept a card or left it alone, apart from the Suggested status on its items.

The account section at the end of the page is headed "Keep Mallory's plan?". Its line reads "Create an account to save this plan and add the rest of your family. Enter the email connected to your school:" and labels the field, so the field has no label of its own but is tied to the line for screen readers. Continue is disabled until the field holds an email, using the library's disabled button. 0c-b keeps its own label, "The email your school writes to", and gets the same disabled Continue. 0c-c is the page with the email typed and Continue enabled, and 0c-d shows Tuesday kept, Thursday's reminders opened with Change, back-to-school night skipped and Friday untouched.

Build from the post-review frames the screen map names, and where a frame and the fixtures disagree, the fixtures win. The frames hide Remove with an instance override because ReminderItem has no read-only variant, and the Suggested tag is a local frame (O39), so render the read-only row and the tag with the existing parts and note both rather than adding raw values. Replace "Add to the plan" and "Not this time" on the draft, and update the readings O44 recorded. Change the copy in src/copy and the seed to the fixtures' words. The fixtures test may fail when this starts, on strings fixtures 3.57 retired, such as the draft's old heading, the coach's paragraph and the account section's old line, so replace those strings rather than the test. Keep the dev links working for 0c, 0c-b, 0c-c and 0c-d, and change a test only where the requirement changed, saying which.

Before you change any code, write a plan and wait for my review of it. The plan should list the files it touches, the state each card can be in, what Continue saves from each state, and the frame ID you will compare each state against.

When the work is done, commit with npm run check && git commit. Play C-00 from the splash to her first board twice, once keeping every card and once leaving every card alone, and once more skipping back-to-school night, and check that the first board shows what each path should. Render 0c, 0c-b, 0c-c and 0c-d at 440 x 956 beside their frames. A difference you can't fix goes in docs/issues.csv with the frame ID. Set O46 to FIXED only if every state matches or has a row, and leave O39, O40 and O41 OPEN.

End the stage with the commands you ran and their output, the screenshots beside their frames, what the first board showed on each path, and the issue rows you added or changed.
```

**Why this stage is shaped this way.** Greg wants one treatment for every coach suggestion, so the draft is where it is proved first, on the screen every investor and test parent sees before their first board. The prompt spells out what Continue saves from an untouched card, because that is the choice a build agent would otherwise make on its own. Whether Keep, Change and Skip reach the review card and the coach card stays open in O46 until Greg decides.

---

## Live mode

Greg made live mode the next work on December 1, 2026 (spec §21, F41, issues B1 to B7). Each backlog line under "Next: live mode" is one stage with its own prompt below, run the same way as every other stage. B1 is Greg's checklist rather than a prompt, because it creates accounts and keys that only he can create.

Live mode differs from the stages before it in three ways, and every prompt below relies on AGENTS.md, "Live mode", for the rules. It talks to real services, so a mistake can leak a key or spend money. It is a spike, so what the agent finds out matters as much as what it builds, and every surprise goes in docs/issues.csv. And the scripted demo must behave exactly as it does today, so the existing tests are the guard, and none of them changes.

### B1: Greg's checklist

Do the first part before live mode stage 1 starts, and each later part before the stage that needs it.

**Before stage 1 (B2)**

1. Merge PR #38 and the live mode documents branch, so main holds spec 0.59 and fixtures 3.58.
2. Create a Supabase project on the free plan, in a US West region, named for the prototype, such as "mvp-live-mode". Keep the database password in your password manager.
3. From the project's API settings, copy the project URL, the public key and the secret key. Older projects call the last two the anon key and the service role key.
4. In Netlify, under Site configuration and Environment variables, add `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` with the URL and the public key, and `SUPABASE_URL` and `SUPABASE_SECRET_KEY` with the URL and the secret key. Never give the secret key a `VITE_` name, because Vite puts every `VITE_` value into the browser.
5. Put the same four lines in a `.env` file at the repository root. Git ignores it, and the build agent never reads it.
6. When stage 1's plan asks to install `@supabase/supabase-js` and `netlify-cli`, approve both, then run `npx netlify login` and `npx netlify link` once in a terminal, so the Netlify functions run on your machine with the site's variables.
7. Each stage writes its tables and rules as SQL files in `supabase/migrations/`. Open each new file, read it, and run it in Supabase's SQL editor, in the order of the file names.

**Before stage 2 (B3)**

1. In Supabase's Authentication settings, turn off new sign-ups, so only accounts you create can sign in.
2. Create the test accounts in Authentication, Users: one for Charlotte and one for Edward, each with an email alias you control, such as yours with "+charlotte" before the @, and a password from your password manager. Write their user IDs into the household seed script when stage 2 asks for them. No account holds a real child's details.

**After stage 2b (B14)**

1. Keep the four `LIVE_` lines in your local `.env`. The app no longer reads them, but `npm run test:policies` signs in with them for its run, and they never go to Netlify. Keep the two test accounts' passwords in your password manager too, which fills them in the debug menu on the laptop and on your phone.

**Before stage 4 (B5)**

1. In the Anthropic Console, make a workspace for live mode, set its monthly spend limit, and create an API key in it.
2. Add `ANTHROPIC_API_KEY` to Netlify and `.env`, `COACH_MODEL` with the model you choose, such as `claude-sonnet-5-5`, and `COACH_DAILY_LIMIT_USD` with the most the coach may spend in a day, such as `3`.

**Before stage 5 (B6)**

1. Create a Google Cloud project, enable the Google Calendar API, and set up the OAuth consent screen as External, left in Testing, with the team's Google accounts as test users.
2. Create an OAuth client for a web application, with `http://localhost:8888` and the Netlify site's address as authorized origins and the redirect addresses stage 5's plan gives you.
3. Add `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` to Netlify and `.env`. Connect only a calendar made for testing, never your own.

**Before stage 6 (B7)**

1. Choose the maps service, create its key with a daily quota, and add it under the name stage 6's plan gives.

### Live mode stage 1: the data interface and the database

```text
This session builds live mode stage 1, the line "B2, C90: the data interface and the database" under "Next: live mode" in docs/backlog.md.

Read these before anything else:
- AGENTS.md, "Live mode", and the rules it points to.
- docs/spec.md section 21 (Live mode) in full, section 15 (Demo controls), section 16 (Data model) and section 17 (Technical stack).
- docs/story-fixtures.md section 4, "Demo controls", and Appendix B item 158.
- The rows B1, B2 and C90 in docs/issues.csv.
- src/demo/session.js, src/components/Demo/DebugMenu.jsx and src/copy/demo.js.

Live mode sits beside the scripted demo. This stage puts one data interface between the household session and where its state comes from. The scripted source does exactly what the session does today, reading the seed, and the live source reads and writes a test household in Supabase. No screen may know which source is in use. Write the interface in src/live/ so that a later stage can add requests, the coach and the calendar to it without touching the screens.

Create the tables households and plans, with row-level security turned on, as SQL files in supabase/migrations/ that Greg applies by hand. Until stage 2 adds sign-in, row-level security allows nothing from the browser, and a Netlify function using SUPABASE_SECRET_KEY reads and writes one test household, identified by a fixed slug such as "charlotte" that seeding creates, so stage 1 needs no new environment variable. Seeding writes the scripted state of C-01 into plans. Reset and a jump in the switcher re-seed it after the confirmation in fixtures section 4. Writes are debounced so a burst of taps is one write.

The debug menu's choice reads "Scripted demo · Live mode", with the words from fixtures section 4 and nothing else. Live mode is off whenever the prototype loads. If the database can't be reached, show the fixtures' line and its button. Change the two code comments C90 names so they no longer say Alpha 2.

Add npm scripts for running the Netlify functions locally, such as "dev:live": "netlify dev", and write .env.example listing every variable name with no values. Never read .env. Two packages are new, @supabase/supabase-js and netlify-cli as a dev dependency, so name them in the plan for Greg to approve.

Before you change any code, write a plan and wait for my review of it. The plan should give the interface's functions, which session actions write to the database and when, the SQL for both tables with their policies, the functions and the variables each one reads, and how the scripted path stays unchanged.

When the work is done, commit with npm run check && git commit. Every existing test must pass without being changed, because that is the proof the scripted demo still behaves as before. Add tests for the interface with the live source replaced by a fake. Then, with Greg's .env in place, run npm run dev:live, switch to live mode, add an item in the game plan, reload, and show that it is still there, then reset and show that it is gone.

End the stage with the commands you ran and their output, the SQL files for Greg to apply, a screenshot of the debug menu in each state, what you saw on reload and reset, and the issue rows you added, including anything about the data model the technical lead should know.
```

### Live mode stage 2: test accounts and permissions

```text
This session builds live mode stage 2, the line "B3: test accounts and permissions" under "Next: live mode" in docs/backlog.md.

Read AGENTS.md, "Live mode", docs/spec.md sections 4, 9 and 21, fixtures section 4, "Demo controls", the rows B1 and B3 in docs/issues.csv, and the code stage 1 added in src/live/ and supabase/migrations/.

Add sign-in to live mode from the debug menu with Supabase Auth, using the test accounts Greg created, and the words in fixtures section 4. Add the household_members and requests tables as section 21 describes, and replace stage 1's function-only access with row-level security: a parent reads and writes her household's plan, an adult reads the households they belong to, and an adult reads only the requests sent to them. Seed a second test household of Edward's own, so the same adult belongs to two households and sees different things in each. Stage 1's function that used the secret key for the browser's reads and writes goes away.

Write tests that run against the policies, signed in as each account, and show that Edward can't read Charlotte's plan, can read a request she sent him, can't read one she sent someone else, and sees his own household's plan in full. If a rule can't be expressed in row-level security, don't work around it in the browser. Write it in docs/issues.csv as a finding for the technical lead and stop.

Before you change any code, write a plan and wait for my review of it. The plan should give the SQL for every table and policy, each test and what it proves, and what the debug menu shows signed out and signed in.

When the work is done, commit with npm run check && git commit. Sign in as Charlotte in one browser and Edward in another and show what each can load. End the stage with the commands you ran and their output, the SQL files for Greg to apply, the policy tests' results, screenshots of both browsers, and the issue rows you added.
```

### Live mode stage 2b: password sign-in

```text
This session builds live mode stage 2b, the line "B14: password sign-in, so the deploy preview and a phone can sign in" under "Next: live mode" in docs/backlog.md.

Read AGENTS.md, "Live mode", docs/spec.md section 21, "Turning it on" and standing decision 5, fixtures section 4, "Demo controls", and Appendix B item 159, the rows B13 and B14 in docs/issues.csv, and the code stage 2 added in src/live/ and netlify/functions/.

Replace stage 2's one-tap sign-in with an email and a password. In live mode, before signing in, the debug menu shows the line, the fields Email and Password and the button Sign in, with the words from fixtures section 4 and nothing else. The browser signs in to Supabase Auth itself with signInWithPassword and the publishable key. The fields carry the autocomplete values a password manager needs, username and current-password, and the text she types is Body large, as AGENTS.md rule 17 requires. A wrong email or password shows "That email and password don't match a test account.", and a network failure shows the existing line that live mode can't reach the database. The session stays in the browser's storage, so a reload returns to the scripted demo as always and choosing live mode again loads the household without asking for the password. Choosing the scripted demo, or Sign out and return to the scripted demo, signs out. Signed in, the menu shows "Signed in as" and the name from the account's household_members row.

Delete netlify/functions/sign-in.js and its test, and take the four LIVE_ names out of .env.example and the README. No function and no environment variable may hold a password afterwards. Nothing else about the policies changes, and the policy tests keep reading the test accounts' credentials from the local .env only for the test run.

Before you change any code, write a plan and wait for my review of it. The plan should give the debug menu's states, where the session is stored and when it ends, and the files it deletes.

When the work is done, commit with npm run check && git commit. Sign in as Charlotte on the Netlify deploy preview in a laptop browser and as Edward on Greg's phone, and show each household loading, a wrong password showing its line, and a reload that returns to the scripted demo and then opens live mode without the password. End the stage with the commands you ran and their output, screenshots of the debug menu in each state on both devices, and the issue rows you added.
```

### Live mode stage 3: live requests between two devices

```text
This session builds live mode stage 3, the line "B4: live requests between two devices" under "Next: live mode" in docs/backlog.md.

Read AGENTS.md, "Live mode", docs/spec.md sections 9 and 21, the moments C-02 and C-04 in docs/story-fixtures.md with their parts of section 4, the row B4 in docs/issues.csv, and the code stages 1, 2 and 2b added. Both devices sign in with the password sign-in stage 2b built.

In live mode, a request Charlotte sends, starting with C-02's request to Edward and C-04's library run, is written to the requests table with exactly what she sent. Edward, signed in on another device, sees it as the request card spec section 9 describes, and his "Yes, I can" or "No, I can't" reaches Charlotte's plan through Supabase Realtime without a reload, with the status and words section 4 gives. View as is hidden in live mode. A request for someone without MVP gets a row in request_links with a token made from at least 128 random bits and an expiry, and a Netlify function exchanges an unexpired token for that one request and nothing else, which the existing single web page then shows. A text message hands off to the phone's Messages app through an sms: link with the message and the link filled in. MVP sends nothing itself.

Before you change any code, write a plan and wait for my review of it. The plan should give the tables and policies it adds, how a request moves through its statuses, the function for the web page and what it refuses, and how the realtime subscription starts and stops.

When the work is done, commit with npm run check && git commit. Play C-02 with Charlotte on a laptop and Edward on Greg's phone, through the Netlify deploy preview, and show the answer arriving. Show that an expired or altered token gets nothing. End the stage with the commands you ran and their output, screenshots of both devices before and after the answer, the SQL files for Greg to apply, and the issue rows you added.
```

### Live mode stage 4: the live coach

```text
This session builds live mode stage 4, the line "B5: the live coach" under "Next: live mode" in docs/backlog.md.

Read AGENTS.md, "Live mode", and rules 7, 8, 10 and 15. Read docs/spec.md sections 5, 6, 7, 14 and 21, docs/story-fixtures.md section 2, section 4, "Requests", and the moments C-01, C-03a, C-08 and C-08b, the rows B5, B9, B19, B20 and B24 in docs/issues.csv, and the code the earlier stages added.

Wire the debug menu's live mode to a live coach through netlify/functions/coach.js. The function checks that the caller is a signed-in test account, reads the model from COACH_MODEL, and refuses calls once the day's cost passes COACH_DAILY_LIMIT_USD, showing the fixtures' line for the limit. Put the model behind one coach interface in src/live/, so changing provider changes one file. Build the coach's instructions from spec section 14 and fixtures section 2, and give it the household's plan and the children's facts from the plan document, never a chat, a group post or a reply.

What she types or photographs in the capture bar on Today, the Coach tab or the game plan comes back as a read-back in the shape section 7 gives, with each item it adds marked Suggested, a source link to the capture, and a note of how sure the coach is. A question on the Coach tab comes back as an answer under section 14, with the family details it used. Run the voice check on every live line and log each call to coach_calls with its kind, tokens, cost, time taken and voice check result, and never its text. A line that fails the voice check still shows. A slow or failed call keeps the thinking dots for up to 20 seconds, then shows the capture failure words.

What the coach adds is kept as records in the household's plan document, each with its capture and how sure the coach is, and laid over the scripted plan the way stage 3 lays answers over it (src/live/requests.js), so the screens draw the coach's items without knowing they are live. Greg chose this over copying every item into the database first (spec section 21, standing decision 4; issue B9). Extend src/live/document.js and its checks, and the database trigger if it needs to, so a document with coach items still passes.

When a person answers "No, I can't" and the moment scripts no decline, the live coach writes the coach card that recommends a way forward, following section 14 and the coach card rules in section 5 (issue B20). The web page for a link that no longer opens shows the line fixtures section 4 now gives under the wordmark (issue B19). Watch for issue B24 during the two-device checks, and fix it if it shows.

Add a script that sends the captures in Charlotte's fixtures through the live coach and writes a report of how each read-back differs from what the fixtures expect. Name the new package, @anthropic-ai/sdk, in the plan for Greg to approve.

Before you change any code, write a plan and wait for my review of it. The plan should give the function's checks in order, the shape of what it returns, how the coach's instructions are built and what they include and leave out, and how cost is counted.

When the work is done, commit with npm run check && git commit. Run the report script and play C-01's newsletter and C-08b's question in live mode. End the stage with the commands you ran and their output, the report, the cost of each call you made, screenshots of a read-back and an answer, and the issue rows you added, including every kind of mistake the live coach made.
```

### Live mode stage 5: a test Google Calendar, read-only

```text
This session builds live mode stage 5, the line "B6: a test Google Calendar, read-only" under "Next: live mode" in docs/backlog.md.

Read AGENTS.md, "Live mode", and rules 2 and 4. Read docs/spec.md sections 7 and 21, fixtures section 4, "Demo controls", the row B6 in docs/issues.csv, and the code the earlier stages added.

Connect a test Google Calendar to Charlotte's test account from the debug menu, read-only, through Google's OAuth in testing mode, with the token kept server-side and the client secret only in a Netlify function. Read the events of the current real week and place each on the same weekday and time in the demo week, as section 21 describes, with the calendar mark. An event that runs into the plan is marked as a conflict, as section 7 says. MVP never writes to the calendar, and its scope is read-only.

Before you change any code, write a plan and wait for my review of it. The plan should give the OAuth flow step by step with the redirect addresses Greg needs to enter, where the token is stored and who can read it, and how each kind of event is placed in the demo week.

When the work is done, commit with npm run check && git commit. Connect a test calendar holding a one-off event, a recurring event, an all-day event and an event with no place, and show what each became. End the stage with the commands you ran and their output, screenshots, and an issue row for each kind of event that didn't map cleanly.
```

### Live mode stage 6: drive times

```text
This session builds live mode stage 6, the line "B7: drive times" under "Next: live mode" in docs/backlog.md.

Read AGENTS.md, "Live mode", docs/spec.md section 5 on leaving times and section 21, the row B7 in docs/issues.csv, and the code the earlier stages added. Greg has chosen the maps service and added its key.

In live mode, leaving times use drive times from the maps service between the places in the plan, under the rule in section 5, through a Netlify function that caches each pair of places for the session and logs each call's cost to coach_calls. The scripted demo keeps its fixed values.

Before you change any code, write a plan and wait for my review of it. When the work is done, commit with npm run check && git commit, show a leaving time that changed and why, and end the stage with the commands you ran and their output, the cost of the calls, and the issue rows you added.
```

**Why live mode is shaped this way.** Each stage answers one question the beta has to answer, in the order the architecture document ranks them: whether one data interface can carry both sources, whether the permissions hold across households, how requests feel between two real people, how a live coach behaves and what it costs, how untidy real calendars are, and what real drive times change. Every stage ends with findings for the technical lead as well as code, because the lead may keep or discard the code, and the findings are what carries over.

---

## The weekend stage: the weekend Charlotte is away

Y19 and Y5 landed on November 23, 2026, and Greg accepted starting point C as drawn (Y14), so this prompt is ready to run. Edward's view after he answers, frame 3160:16646, keeps an older layout that Greg accepted for now (Y20), so the agent builds it as drawn.

```text
This session builds the weekend stage, the weekend Charlotte is away. Its lines are under "The weekend stage: the weekend Charlotte is away" in docs/backlog.md.

Read these before anything else:
- docs/spec.md section 20 (The playbook) in full, and Appendix B for F37.
- docs/screen-map.md, the section "Starting point C: the weekend Charlotte is away", and the frames it names.
- docs/story-fixtures.md section 3, "The weekend Charlotte is away" and the moments C-10, C-11, C-12, C-13 and C-15, with their branches, and the matching parts of section 4.

The weekend playbook is a view in the game plan. Charlotte hands the weekend to Edward, the coach drafts each day child by child, every part reads as suggested until Edward answers, and Edward answers each part with "I'll take this", "Suggest a change" or "Ask someone else", or takes all of it at once. This journey's rules apply to playbooks only, so nothing built here changes how the demo week behaves. C-14 is retired and is not built.

Add the weekend to the seed first, one moment at a time, with npm run check after each, then build the playbook on Charlotte's side and Edward's side through View as.

Before you change any code, write a plan and wait for my review of it. The plan should list the seed additions by moment, every playbook screen with its frame ID, and the states the plan's pill moves through.

When each line is done, commit with npm run check && git commit. Play C-10 to C-15 from start to finish on both sides, render each screen at 440 beside its frame, and fix the differences. A difference you can't fix goes in docs/issues.csv with the frame ID.

Build the rows of the Motion table in spec section 19 marked for this stage, using only the motion tokens in src/tokens.css, and nothing that the table does not list. The stars on Ruth's web page reuse the component from Stage 4.

End the stage with the commands you ran and their output, screenshots of each moment on both sides, a list of each motion this stage built, with the dev link and the tap that shows it in the running app and what it does with reduced motion turned on, and the issue rows you added.
```

---

## The review prompt

Run this in a new session, separate from the build session, once the stage reports that it is done. Replace the stage name and the first commit of the stage.

```text
Review {stage name} of the alpha, such as "Stage 6" or "live mode stage 2", before Greg's review. You did not write this code, and you should judge it only against what it was asked to do.

Read the stage's lines in docs/backlog.md, the spec sections they name, AGENTS.md, and the diff from commit {first commit of the stage} to HEAD.

Report only gaps that affect correctness or the stated requirements:
- a backlog line that isn't fully built;
- behavior that contradicts the spec;
- a word or value on screen that doesn't appear in docs/story-fixtures.md, apart from the live coach's own lines in live mode;
- a design value that doesn't come from src/tokens.css;
- a break of any rule in AGENTS.md under "Rules that must never be broken";
- a check, test or script that was changed in a way that weakens it;
- anything built that the spec puts out of scope.
- in a live mode stage, a secret key that could reach the browser, a Netlify function that doesn't check the caller, a table without row-level security, a path that passes chat or group text to the coach, or a change to how the scripted demo behaves.

Don't report style preferences, possible refactors or tests for cases that can't happen, because chasing those adds code the prototype doesn't need. For each gap, give the file and line, the requirement it misses, and where that requirement is written. If you find nothing that meets this bar, say so.
```

Greg pastes the reviewer's findings into the build session with one line: "Fix these, run npm run check, and add the evidence to your report." A finding that Greg disagrees with is dropped, not argued.

## When a stage stops early

An agent sometimes ends its turn with a summary and an announcement of what it will do next, without doing it. When that happens with lines still open and nothing blocking them, send this:

```text
Lines {numbers} of this stage are still open. Continue with them. If one is blocked, say what is blocking it and carry on with the others.
```

If two or three nudges in a row don't move the stage forward, the run is stuck rather than paused. End the session, note in the issues file what blocked it, and start fresh from the last good commit with the stage prompt and one paragraph about what went wrong.

## Running the stages in Claude Code

The prompts work with any agent, and Claude Code, the agent chosen under C57, has four features that do the same work more reliably:

- **Plan mode** keeps the agent from changing files while it writes its plan, and lets Greg edit the plan in his text editor before approving it. Start each stage in plan mode, and paste the prompt as it is.
- **A Stop hook** can run `npm run check` at the end of every turn and keep the turn going until it passes. This turns "run the check before every commit" from an instruction into a rule the agent can't skip.
- **A reviewer subagent** runs the review prompt in its own context and hands the findings straight back to the build session, so Greg doesn't copy them between windows.
- **`/clear`** gives the fresh context between stages without opening a new terminal, and `/context` confirms that `CLAUDE.md` and `AGENTS.md` loaded.

The Stop hook isn't set up yet. Running the full check, including the build, at the end of every turn may be slow, so decide after Stage 1 whether to add it, and until then `npm run check` stays an instruction. With another agent, these steps are done by hand: the "wait for my review" line stands in for plan mode, and the review prompt runs in a second session.
