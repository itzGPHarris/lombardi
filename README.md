# Most Valuable Parent: investor prototype

This repository holds the web prototype of Most Valuable Parent (MVP), a planning app and support system for busy parents. It exists to raise a funding round. It is a scripted demonstration rather than a working beta: every coach response, every capture and every reply from another person comes from prepared data, so the demo behaves the same way every time and never waits on a network or a model. Beside it sits live mode, a debug-only spike that runs the same screens against real services for the team's test accounts (spec §21).

If you are the engineer inheriting this, start with `docs/spec.md`, then `docs/story-fixtures.md`, then `AGENTS.md`, which is what the build agent reads before working here.

## What the demo shows

The demo follows each household across a stretch of its week as a series of moments, each with an ID such as C-03 for Charlotte's third. Within a household the moments run in order, so the presenter can show the same plan changing over several days. The presenter can show a newsletter arriving, a request going to Edward, and two girls getting out the door. Later in the week a pickup reopens when Edward's Thursday changes, and a question is asked once the house is quiet. A second journey follows the next week, when Charlotte goes away for a weekend and hands it to Edward in a weekend playbook (C-10 to C-13 and C-15).

The demo runs on a fixed calendar, with the demo week starting on Monday, Oct. 12, 2026, and Charlotte's first night on Monday, Oct. 5. Today's dateline shows the date, and everything else names the day of the week. The prototype never reads the device clock, so it behaves the same way whenever it is presented. The demo week's Monday is held in one place, `meta.demoWeekStart` in each seed file, and changing it moves the whole demo to another week. There is no set presentation date, so leave it alone before a pitch: the demo stays in its October week and tells its story in days of the week and times of day. Move it only to take the whole demo to a new season, such as a school break or the spring.

Charlotte and Edward's household is built from fixtures version 3.58 and spec v0.59. Calypso, Alexandra and Ben, and Marcus are added when their fixtures are rewritten.

## Running it

```
npm install
npm run dev
```

During development, `/?shell=today` (or `tab-list`, `page`, `conversation`, `composer`, `onboarding`, `sheet` or `still`) draws each empty layout shell for comparing with its reference board, and `&scrolled=1` shows it scrolled. The gallery is left out of production builds.

Also during development only, `/?moment=C-03b&steps=2&at=14:05` opens a moment on Today with some of its scripted steps played and the demo clock at a time inside it. For C-00, `&screen=0f` opens onboarding at one of its ten screens (`0s`, `0w`, `0a`, `0t`, `0c`, `0e-p`, `0q`, `0f`, `0p` or `0j`) or at one of their states (`0w-b`, `0w-c`, `0a-b`, `0a-c`, `0a-d`, `0a-e`, `0c-b`, `0c-c`, `0c-d`, `0q-b`, `0q-d` or `0f-b`), and a retired screen's ID opens the splash. `&failure=unreadable` or `slow-read` (on `0a-c`), `slow-draft` (on `0t`) or `account` (on `0p`) shows a failure state, and `&branch=skipped-capture` (or `plan-b`) opens her first board on that branch. `&page=draft:req-edward-thu` opens a page inside the tab, `&viewas=edward` opens the moment from a recipient's side, and `&notice=conflict` shows the conflict notice on the game plan, which no moment raises. None of these exist in a production build.

Before committing, run `npm run check`, which runs the linter, the voice check, the tests and the build in that order. The voice check reads every coach line in the seed files for the house voice rules. It also fails on any calendar date typed into the seed, the articles or the interface copy, because dates on screen are worked out from the demo calendar. Since Stage 2 the check also fails if the seed, the articles or the copy folder is empty, and the tests include the fixtures test, which fails on any displayed word that is not in `docs/story-fixtures.md`, and the leaving time test.

The prototype deploys to Netlify from `main`.

## Live mode

Live mode (spec §21) is for the team, never for a presented demo. It runs the alpha against a Supabase database with test accounts and row-level security, live requests between two devices, a live coach, a test Google Calendar and drive times, and it is built in the stages under "Next: live mode" in `docs/backlog.md`. Only invented data goes into live mode.

To run it locally, log in to Netlify and link this folder to the site once with `npx netlify login` and `npx netlify link`, then run `npm run dev:live`, which serves the app and its Netlify functions together at http://localhost:8888 with the variables from the linked site. `.env.example` lists every variable name. Secret keys live only in Netlify's environment variables and in `.env`, which git ignores, and only the two `VITE_` names ever reach the browser. Each stage's SQL is in `supabase/migrations/`, applied by hand in Supabase's SQL Editor in the order of the file names.

Turn live mode on from the debug menu in the household switcher, then sign in with a test account's email and password, which your password manager fills. The browser signs in to Supabase directly, so it works the same under `netlify dev`, on a deploy preview and on a phone, and no Netlify function or environment variable holds a password (issue B14). The session stays in the browser until you choose the scripted demo or Sign out and return to the scripted demo. The prototype always loads in the scripted demo, and choosing live mode again after a reload opens the household without asking for the password. Charlotte's household opens where it was left, starting at C-01 the first time. Edward, who is in Charlotte's circle, opens as the recipient: his Today shows the requests she has sent him, and View as is hidden in live mode. In live mode a jump or Reset asks before it starts the moment again, because it clears what was written, including the requests she sent. Every tab in one browser shares one sign-in, so use two browsers, two Chrome profiles or two devices to be signed in as Charlotte and Edward at once.

The data interface is in `src/live/`: `source.js` describes it, `scriptedSource.js` reads the seed, `liveSource.js` debounces reads and writes through `database.js`, which talks to Supabase with the publishable key and the signed-in adult's token, `auth.js` signs in to Supabase Auth with the email and password typed in the debug menu, and `document.js` is the saved document's shape. Row-level security in `supabase/migrations/` decides what each adult can read and write, and `npm run test:policies` tests it against the real project, signed in as each account with the test accounts' credentials from your local `.env`, which only that run reads. It isn't part of `npm run check`, which stays offline.

Requests are live too (issue B4). When Charlotte sends a request in live mode, the request is written to the `requests` table exactly as she sent it. Edward answers on his own device, and his answer reaches her plan through Supabase Realtime without a reload (`src/live/requests.js`, `requestsDatabase.js` and `useLiveRequests.js`). A request to someone without MVP opens her own Messages app with the fixtures' text and a link of the form `/r#<token>`. The token sits after the #, so it never reaches the server, and the database keeps only its hash, for 7 days. The page at `/r` posts the token to `netlify/functions/request-link.js`, which uses the secret key to exchange an unexpired token for that one request. The function needs `SUPABASE_URL` and `SUPABASE_SECRET_KEY` in Netlify's variables for every context it runs in, deploy previews included. `npm run test:policies` also checks requests and links, and it reads `SUPABASE_URL` and `SUPABASE_SECRET_KEY` from `.env` for that run. If you set `LINK_FUNCTION_URL` to a deployed `/.netlify/functions/request-link`, it also checks that a valid token opens there and that an altered or expired one gets nothing.

The coach is live too (issues B5, B9 and B20). In live mode, what Charlotte types or photographs in the capture bar on Today, the Coach tab or the game plan, and every question on the Coach tab, goes to `netlify/functions/coach.js`. The function checks that she is signed in and a parent of the household, stops once the day's cost passes `COACH_DAILY_LIMIT_USD` (counted from midnight in Los Angeles), builds the coach's context itself from the seed and her plan document, never from a chat, a post or a reply, and calls `COACH_MODEL` through `src/live/coachModel.js`, the one file that knows the provider. Every line is voice-checked, a line that fails still shows, and each call is logged to `coach_calls` with its tokens, cost, time and voice result and never its text. What the coach adds is kept as records in the plan document and laid over the scripted plan (`src/live/coachItems.js`): her own words join as hers, and anything from someone else waits as Suggested. A "No, I can't" the moment doesn't script gets a coach card from the live coach. Photos are read but not kept. `npx netlify dev:exec node scripts/coach-report.mjs` sends Charlotte's fixture captures through the live coach and writes how each reply differs from the fixtures to `Claude outputs/live-stage-4/coach-report.md`, and `npx netlify dev:exec node scripts/coach-calls.mjs` prints today's calls and their cost.

## Presenting it

Open the app on a laptop or a 1920 × 1080 display. The prototype opens on Charlotte's onboarding at the splash: tap the splash to begin, and the thinking and getting ready screens move on by themselves. Jumping to C-00 or using Reset starts onboarding again from the splash with nothing kept. The hidden household switcher (spec §15) opens from a long press on the parent's monogram. On a screen without one, such as the splash, onboarding, a composer or a chat, long-press the screen or its top bar instead (issue X4). The switcher lets you choose a household, jump to any moment by ID, see a moment from the recipient's side with View as, show the app in a phone frame or at full width, and reset a household before the next run. Each moment opens in exactly the state the fixtures describe, whatever was tapped before, so you can jump straight to any of them.

On a phone, present from the Home Screen. In Safari, open the deployed prototype, tap Share, then Add to Home Screen, and keep the name "Most Valuable Parent". Opened from its icon, MVP runs full screen with no address bar, and the tab bar clears the home indicator. A page in the browser can't hide Safari's own bars, so do this once on every demo phone and every user-testing phone before the session (issue C81).

Within a moment, the scripted steps play as you tap, in the order the fixtures give them: Send on a draft, Add to the game plan, the coach card's button, the capture bar's arrow. A step with no tap of Charlotte's, such as a reply arriving in a chat or a group, or the share from WhatsApp in C-01, plays from Play the next step in the switcher, so nothing runs on a timer and you set the pace. A request's answer plays from the recipient's side: choose Edward, Min-jung or Ms. Reyes under View as and tap "Yes, I can", then choose Charlotte again to see the answer arrive. Where the fixtures script what she types, the field fills in the words when you tap it. A tap the moment does not script changes nothing.

At full width, Today, Coach, Team and Kids keep their phone layout in a centered column beside the sidebar, and so does the game plan below 1280 px, which opens into seven columns from 1280 px. The phone frame is the better way to show them.

Never turn on live mode in the debug menu during a presented demo. It needs a network connection and adds wait time.

The presenter script is a separate document. It refers to moments by ID and is written once the prototype runs, so its timings are measured rather than promised.

## Where things live

| Path | What it holds |
| ----- | ----- |
| `docs/spec.md` | What to build and how we know it is done. The source of truth for behavior. |
| `docs/story-fixtures.md` | Every household, every moment and every word on screen. The source of truth for content. |
| `docs/brief.md` | Why, for whom and how it should feel. |
| `docs/issues.csv` | Problems and open decisions, with their status. |
| `docs/backlog.md` | The build order. |
| `docs/wireframes/` | Grayscale wireframes, numbered as the spec cites them. Not in the repository yet (issue C58). |
| `docs/screen-map.md` | Which Figma frame each screen is built from, by frame ID. |
| `docs/archived docs/` | Pass files, earlier versions and session reports. Never read for the build. |
| `src/tokens.css` | Every design value, exported from Figma. |
| `src/data/households/` | One JSON seed file per household. |
| `src/data/articles/` | The MVP Editorial articles. |
| `src/copy/` | Every interface label, heading and button. |
| `scripts/voicecheck.mjs` | The voice and date check. |
| `src/live/` | Live mode's data interface and coach interface. |
| `netlify/functions/` | Live mode's functions, debug only. |
| `supabase/migrations/` | Live mode's tables and row-level security. |

## Changing things

Content changes start in the fixtures, then move into the seed files, so the two never drift. Behavior changes start in the spec. A new feature idea gets an F-number in the spec's Appendix B before anything else happens to it, and an observed problem gets a row in `docs/issues.csv`. Status lives only in the issues file, and the backlog holds order only.

## Stack

React and Vite on Netlify, plain CSS modules with every value in `src/tokens.css`, Material Symbols and Lucide icons drawn through one `Icon` component, and Fraunces, Inter and JetBrains Mono self-hosted through `@fontsource`. JetBrains Mono sets one thing, the labels the coach owns, such as the coach card's label. The scripted demo has no backend and no persistence: its state lives in the running app and resets on reload. Live mode adds Supabase and Netlify functions for the team's test accounts only. The alpha is built with Claude Code running Claude Opus 5.5. The documents call whoever writes the code the build agent, and it works from `AGENTS.md`, which Claude Code reads through `CLAUDE.md`.
