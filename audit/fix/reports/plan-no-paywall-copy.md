# Plan: replace "No paywall" with a claim that stays true

Phase 1 only. No source file edited, no SQL write run. Line numbers are from the working tree on 2026-12-25 and may move, because two builders are editing. Find text by content.

## What is true today (checked in code and database)

- Two features can be premium: `game-plan` and `ranking-boards` (`PREMIUM_FEATURES`). Every gate in app, components and lib leads to one of those two.
- The live settings row stores only sales on and start date 2027-02-01. The code defaults fill the rest: Game Plan premium on, ranking board limit off. So today the state is "on, before the date".
- Team and trade reviews are also sold.
- The eight tools in `lib/tools-catalog.ts` are free. Three need a free account: On The Clock, Manager Pulse, Free Agent Finder.
- The Game Plan is not in the tool catalog, the menu's tool list or any tool page, and no visitor copy found calls it a tool. It is called a page, a plan or a report. "Every tool is free to use" is therefore safe. Keep it that way: never call the Game Plan a tool.

## Main finding

"No paywall" is already gone from the source code. An earlier commit (4e9f88d1) replaced it, following the table in `docs/beacon-plus-design.md` section 8. It survives only in the database, in the Signal Guide help panel: five rows say "no paywall" (D1 to D5 below), and two of those also say there is no premium tier.

## Wording

Label, my pick: **Free tools, optional upgrades**

Sentence form: **Every tool is free to use, and paid upgrades are optional.**

Why: it says both halves of the owner's sentence in four words. It does not say the whole site is free. It is true with every switch on or off, because reviews are also sold and nothing has to be bought.

Runners-up:

- "Free tools and rankings". Already live in the home page hero as the replacement for "No paywall", and true in every state. It does not mention that upgrades exist.
- "Mostly free". Already used on three share cards and in About, and true in every state. It sounds like a hedge and names nothing.

Rejected from the orchestrator's list:

- "Free to use" on its own reads as the whole site, and the Game Plan is a whole page a free account cannot open once its switch is in force.
- "Free tools, optional Plus" is wrong while sales are off, and "Plus" means nothing to a new visitor.

Short form for share card tags, where the full label may not fit: "Free tools".

Existing sentences such as "Most of it is free" are true in every state and stay.

## Class (a): false or misleading, 12 instances

### Database, 6 rows in `guide_entries` (all published, shown in the Signal Guide panel)

The panel prints plain text, so no links. No row feeds structured data or a search snippet. The guide endpoint is cached for 5 minutes and may serve the old text for up to an hour more.

| # | Page | Question | What is wrong |
|---|---|---|---|
| D1 | home | Is FF Beacon really free? | "Yes, completely. There is no paywall, no premium tier, and no locked features." False now |
| D2 | about | Is it really free? | "Yes, with no paywall or premium tier." False now |
| D3 | tools | Do I need an account or a subscription to use these? | "no paywall, and none of them require signing up". Three tools need an account |
| D4 | games | Do I need an account or to pay to play? | "no paywall, and you can play without signing up". Long Shot needs an account |
| D5 | home | What is the FF Beacon Discord? | "No paywall and no gatekeeping." True of Discord, misleading beside a paid plan |
| D6 | home | Do I need an account to use FF Beacon? | "run the tools, and play the games without signing up for anything". Same account errors |

Statements for the orchestrator. Each one is guarded by the md5 of the current text, so it changes nothing if the row was edited since. Expect 1 row each. The table has no trigger, so `updated_at` is set by hand.

```sql
-- D1. Current: "Yes, completely. There is no paywall, no premium tier, and no locked features. Every ranking, tool, and game on the site is free to use, and the help in our Discord is free too. We are a community first, and keeping sharp fantasy football help free for everyone is the whole point."
update public.guide_entries set updated_at = now(), body =
'The tools are, and so are the rankings, the games, the guides and the help in our Discord. Anything we charge for is optional: Beacon Plus, a paid membership, and reviews of a team or a trade written by a person. The Beacon Plus page says what a membership includes and whether it is on sale.'
where id = '8380ec93-7d55-43f1-9270-9b8864824493' and md5(body) = 'fd00cf36baf6a8493393cc73fceda524';

-- D2. Current: "Yes, with no paywall or premium tier. The project is community-first, and the help in our Discord is free too."
update public.guide_entries set updated_at = now(), body =
'The tools are, and so are the rankings, the games, the guides and the help in our Discord. Paid upgrades are optional, and the Beacon Plus page has the details.'
where id = 'e5eeb82c-fc52-45c4-8ef9-c23dc3a2240d' and md5(body) = '2b367ecdafe96f6ba81ccfb5c4ae8a94';

-- D3. Current: "No. Every tool is free with no paywall, and none of them require signing up. An account only adds convenience, like saving your Sleeper username so you do not have to paste it every time."
update public.guide_entries set updated_at = now(), body =
'You do not need a subscription. Every tool is free to use, and paid upgrades are optional. Most tools need no account. On The Clock, Manager Pulse and the Free Agent Finder need a free one. An account also saves your Sleeper username so you do not have to paste it every time.'
where id = 'bb6a569a-eafa-4087-bd34-4a149db2a91f' and md5(body) = 'd4b3583f3080b5206370522c1e419807';

-- D4. Current: "No. The games are free with no paywall, and you can play without signing up. A free account adds perks like removing the guest daily limit, saving your streaks, and putting you on the leaderboards."
update public.guide_entries set updated_at = now(), body =
'You do not have to pay: every game is free. You can start Signal Scout and Would You Rather without an account. Long Shot needs a free one. An account also removes the guest daily limit, saves your streaks and puts you on the leaderboards.'
where id = '1c5e99c6-b028-4624-86dd-26ccbad0bf76' and md5(body) = '911d80df6dda74c67e3728ffabe05c18';

-- D5. Current: "... no matter how new you are. No paywall and no gatekeeping. The homepage shows ..." The rest of the row is unchanged, and it already says the Discord is free.
update public.guide_entries set updated_at = now(), body =
replace(body, ' No paywall and no gatekeeping.', '')
where id = 'da16a6a0-a313-4c6f-a46b-4f9c9da4bc12' and md5(body) = '2c263dc0d2cded6a6799586c9fffb76a';

-- D6. Current: "No. You can browse rankings, run the tools, and play the games without signing up for anything. An account is optional. It saves your league format and data source so the whole site remembers your setup, and it lets you save your Sleeper leagues and build your own ranking boards."
update public.guide_entries set updated_at = now(), body =
'Not for most of it. You can browse the rankings, grade a trade, compare players, price a waiver bid and open a Sleeper league without signing up. On The Clock, Manager Pulse, the Free Agent Finder, Long Shot and some league pages need a free account. An account also saves your league format and data source, your Sleeper username and your own ranking boards.'
where id = 'c6f20e06-95a7-42af-881f-8d306edfc497' and md5(body) = '4dbd49f066af880b5842cf306793fd57';
```

Optional seventh row, D7. "What tools does FF Beacon offer?" (tools page) says "Five, all free." The price claim is true; the count is not, there are eight.

```sql
-- D7. Current: "Five, all free. League Pulse reads your Sleeper league, On The Clock helps during a live draft, Beacon Breakdown compares two players, Signal Check grades a trade, and the FAAB Calculator sets your waiver bid. Every one is built to be screen-reader friendly and explained in plain English."
update public.guide_entries set updated_at = now(), body =
'All of them are free to use. League Pulse reads your Sleeper league, On The Clock helps during a live draft, Beacon Breakdown says who to start, Signal Check grades a trade, and the FAAB Calculator prices your waiver bid. Manager Pulse reports on another manager, the Free Agent Finder checks one player against all your leagues, and Beacon Ranker builds your own rankings. Every one is built to work with a screen reader and explained in plain English.'
where id = 'b0cd9c3c-dce5-4829-b5f8-bae54264c791' and md5(body) = 'e5a87f198929b921f70152c92b6cd698';
```

After running: `select id, body from public.guide_entries where body ~* 'paywall|premium tier|locked features'` should return no row.

### Code, 6 instances

**A1. `lib/llms/context.ts:31` (SITE_CONTEXT, both llms files).** Says the Game Plan "belongs to Beacon Plus, a paid membership" in every state. Wrong today, because it is free until February 1, 2027, and wrong if its switch is off.

- Replace "The Game Plan, a written plan for one team in a Sleeper league, belongs to Beacon Plus, a paid membership. The On The Clock draft helper, Manager Pulse and some league analysis pages need a free account." with "The Game Plan is a written plan for one team in a Sleeper league. The On The Clock draft helper, Manager Pulse, the Free Agent Finder and some league analysis pages need a free account."
- Let the cost follow the switches with the existing `loadMembershipCost()` in `lib/membership/ad-state.ts`, which returns the Game Plan sentence plus the board sentence.
  - `lib/llms/llms-txt.ts`: add option `membershipCost?: string | null`. Push it after SITE_CONTEXT in place of the `boardCost` push. Keep `boardCost` for the /plus link text.
  - `lib/llms/llms-full-txt.ts`: replace option `boardCost` with `membershipCost` in the first `p(...SITE_CONTEXT, ...)` call. It has no other use in that file.
  - `app/llms.txt/route.ts` and `app/llms-full.txt/route.ts`: load it with `loadMembershipCost().catch(() => null)`.

**A2. `lib/llms/llms-full-txt.ts:112`.** Same fault. Replace the first three sentences with: "Every tool listed here is free to use. The Game Plan is a page inside a synced league and is not in this list. The On The Clock draft helper, Manager Pulse and the Free Agent Finder need a free account." Keep the rest.

**A3. `app/page.tsx:296-301`, with `components/blueprint-feature-strip.tsx:85`.** The strip says the Game Plan is "Free with an account." It shows whenever there is no Beacon Plus ad, which includes the state "premium in force, sales off" and a failed price read. The claim is then false.

- Keep the strip's text. Show the strip only while the Game Plan is free.
- In the `Promise.all` at line 283 add `layout.homepage.blueprintStrip.enabled ? loadGamePlanPaywall().then((p) => p.premium, () => true) : true`, named `gamePlanPremium`. The helper is in `lib/membership/game-plan-gate.ts` and reads the same settings.
- Render `plusAd ? <PlusHomeOffer /> : gamePlanPremium ? null : <BlueprintFeatureStrip />`.

**A4. `app/tools/faab/written-sections.tsx:79`** (FAQ on the FAAB page, and its FAQPage structured data, which is built from the same list). "Yes, and it stays that way." is a permanent promise. Replace the answer's opening with "Yes. No account is needed." and keep the last sentence.

**A5. `app/about/page.tsx:269`.** Leaves out one tool that needs an account. New text: "Most of it is free, and most works with no account. Some league pages, live draft help, Manager Pulse and the Free Agent Finder need a free one."

**A6. `app/contact/page.tsx:175`.** Same omission. Change "A free account opens live draft help, Manager Pulse and the league analysis pages" to "A free account opens live draft help, Manager Pulse, the Free Agent Finder and the league analysis pages".

## Label changes: true today, changed so the site says one thing (5)

| # | Place | Now | New |
|---|---|---|---|
| L1 | `app/page.tsx:318`, home hero list, where "No paywall" stood | Free tools and rankings | Free tools, optional upgrades |
| L2 | `app/about/page.tsx:439`, panel heading | Mostly free, funded by one person | Free tools, optional upgrades |
| L3 | `app/api/og/page/[key]/route.tsx:47`, home share card tag | Mostly free | Free tools |
| L4 | same file, line 57, about share card tag | Mostly free | Free tools |
| L5 | same file, line 373, donate share card headline | Mostly free, | Free tools, |

L1 also swaps the decorative open padlock icon (`Unlock`) for `Wrench` from lucide-react, since an open padlock pictures "nothing locked". Remove the `Unlock` import if nothing else uses it. `Wrench` is not imported there yet. L2 loses "funded by one person", but the helper line under it says "One person builds it and pays for it."

## Class (b): true in every state, leave alone

Whole-site claims worded as "most":

- `app/api/og/page/[key]/route.tsx:46`, `app/author/michael/page.tsx:245`, `app/contact/page.tsx:169` (its cost sentence follows the switches), `app/donate/page.tsx:43`, `app/donate/thanks/page.tsx:23`, `components/donate/donate-launcher.tsx:89`, `lib/email/donation-emails.ts:93,123`, `lib/llms/context.ts:27,38`
- Legal pages, no change needed: `app/terms/page.tsx:390`, `app/privacy/page.tsx:317,523`

Tools and rankings are free:

- Search titles and descriptions: `app/page.tsx:90,92`, `app/tools/page.tsx:35-42`, `app/tools/custom-rankings/page.tsx:39`, `app/tools/faab/page.tsx:30`, `app/tools/faab/guillotine/page.tsx:36`, `app/tools/trade-calculator/page.tsx:51`, `app/tools/who-should-i-start/page-helpers.ts:55`
- Page text: `app/page.tsx:440,604,1750`, `app/about/page.tsx:136,522,525`, `app/games/page.tsx:122`, `app/games/would-you-rather/page.tsx:294`, `components/rankings/rankings-view.tsx:390,556`, `lib/rankings/faq.ts:176`, `lib/start-sit/copy.ts:59`, `app/tools/faab/written-sections.tsx:77,266`, `app/tools/on-the-clock/written-sections.tsx:52`, `app/tools/trade-calculator/review/page.tsx:81,126`, `app/guides/fantasy-football-draft-guide/page.tsx:325,769`, `app/guides/fantasy-football-terms/page.tsx:356,645`, `app/guides/how-ff-beacon-works/page.tsx:234,236`, `app/guides/faab-strategy/page.tsx:501`
- "the rest of the free FF Beacon tools" closers: `app/tools/faab/page.tsx:221`, `app/tools/faab/guillotine/page.tsx:192`, `app/tools/league-pulse/page.tsx:531`, `app/tools/trade-calculator/page.tsx:315`, `app/tools/who-should-i-start/page.tsx:698`, `app/guides/page.tsx:106`, `components/discord-cta-section.tsx:39`, `components/beacon-brief/brief-feed.tsx:297`
- Share pictures: every "Free", "Free to read" and "Free to play" tag in `app/api/og/page/[key]/route.tsx` apart from L3 to L5, `app/api/og/waiver-wire/[week]/route.tsx:26,37`, `app/api/og/relay/[slug]/route.tsx:145`, and the tagline and tool tags at `app/api/og/blueprint/[league_id]/[roster_id]/card.tsx:52,287` (they name six free tools and not the Game Plan)
- Payment page text: `lib/donate/stripe.ts:51`

Games, guides, the Brief and Discord are free:

- `app/games/page.tsx:23-28,68-79,133`, `app/games/long-shot/*`, `app/games/signal-scout/*`, `app/games/would-you-rather/*`, `app/page.tsx:365,555,725,1361,1457,1751`, `app/about/page.tsx:158-163,519`, `app/guides/page.tsx:127,316,344`, `lib/nav-tree.ts:157`, `lib/site.ts:340`, `app/editorial-policy/page.tsx:128`, `lib/llms/llms-full-txt.ts:275`, `lib/llms/llms-txt.ts:116`, and the "ask in our Discord, free" closers on the guides, tool pages and Brief pages

An account is free: the sign-in and "Create a free account" lines in `app/login`, `app/games`, `app/leagues`, `components/league-sign-in-notice.tsx`, `components/league-sign-in-panel.tsx`, `components/sleeper-handle/save-handle-notice.tsx`, `components/trade-builder/league-analysis-notice.tsx`, `app/tools/on-the-clock/sign-in-notice.tsx`.

Structured data: `isAccessibleForFree: true` on guides, Brief, season, IDP and waiver pages, and the fixed price of 0 in `webApplicationJsonLd` (`lib/json-ld.ts`) on tool and game pages. No page behind a premium switch uses either one. Beacon Ranker keeps price 0 with the board limit on, because it is still free to use.

Database: no free or paywall claim about the site in articles, relays, editions, `beacon_settings` prompts, other settings rows, source descriptions or poll text. Site layout, membership and product rows have none either. `commerce_settings` has no row, so its code defaults apply. Two other guide rows that call the games or the Discord free are true.

## Class (c): already follows the switches

- `lib/membership/plus-page.ts` (notice, "Is Game Plan free right now?", "What stays free?", board limits) and `components/membership/plus-page-view.tsx:94`
- `lib/membership/copy.ts` and `ad-state.ts`, used by About, Contact, Terms and both llms files (boards only in the llms files, until A1)
- `components/membership/`: `plus-home-strip`, `plus-cockpit-line`, `plus-league-note`, `plus-overview-block`, `member-status-panel`, `game-plan-ahead-notice`, `game-plan-locked-page`
- `components/league-blueprint/blueprint-cta.tsx`, `components/league-shell/jobs.ts:241`, `app/leagues/[league_id]/game-plan/page.tsx:180`, the Game Plan share card at `card.tsx:151`, `app/tools/custom-rankings/written-sections.tsx:72`

## Tests

- `app/llms.txt/route.test.ts`: the mock of `@/lib/membership/ad-state` needs `loadMembershipCost`, returning the Game Plan sentence plus `boards.cost`. The board assertion stays. Add a case that both files carry the Game Plan sentence for free, before and on.
- `components/membership/plus-free-claims.test.ts` (not a guard file): add `/no paywall/i`, `/no premium tier/i`, `/no locked (features|tier)/i` and `/Yes, and it stays that way/i` to `CLAIMS`. The first three have no hit in source today. The last clears with A4.
- A3: no home page test exists. Add a small one only if the condition is moved into a pure helper.
- No other test was found that asserts the sentences being changed. Run `lib/llms/build.test.ts` as well.

## Search snippets and structured data

No search title or description changes. A4 changes one answer in the FAAB page's FAQ structured data; the page and the data share one list, so one edit covers both. The home, about and donate share cards change picture text; caches can keep the old picture for a day or more.

## Order

- `context.ts`, `llms-txt.ts`, `llms-full-txt.ts`, both llms routes, `route.test.ts`, `app/about/page.tsx` and `app/contact/page.tsx` hold the uncommitted board limit work. Apply after that commit.
- The database rows are true with the old code too and can be run at any time.

## Owner decisions

- Approve the label. Nothing in Terms or Privacy needs changing.

## Not checked

- Nothing was rendered. Whether the new label wraps well in the hero list at 360 px needs a look.
- The search was by words and phrases. A claim that uses none of them could have been missed.
