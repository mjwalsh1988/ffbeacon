# FF Beacon microcopy glossary

For every copy reviewer in this audit. Built by searching the code only. No live page was opened and no database was read. Paths are relative to the project root. Line numbers are from the working tree on 2026-12-24.

How to use it
- Section 1 is how names are written. Section 2 is which word to use when the site has several. Section 3 is short column titles. Section 4 is style. Section 5 is where to start cutting.
- Items marked N (name) or T (term) are inconsistencies found in use. There are 13 N items and 18 T items, 31 in all.
- "Keep" means the difference is deliberate, or the owner has to decide. Do not report a "keep" item as a defect.
- Some labels are held by tests (for example the league job labels in components/league-shell/jobs.ts and the tool labels in lib/site.ts). A wording fix there must check the matching test and must not change ids, routes, analytics keys or database values.

## 1. Product and feature names

Write these exactly, capitals included, in running text too.

Site and account
- FF Beacon: the site. Never "FFBeacon" or "Beacon" alone for the site.
- My Beacon: the account area.
- My Signal: the signed-in home page (lib/cockpit/home-label.ts:16). Not the same thing as My Beacon.
- Beacon Plus: the paid membership. The word "Plus" alone is only for the small tag beside a menu row (components/app-shell/nav-mark.tsx:16).
- Personal Team Review and Trade Review: the two paid written reviews.
- Signal Guide: the on-page help.
- Ask BEAM, or BEAM: the assistant.

Tools
- League Pulse. Full title: Sleeper League Pulse.
- Signal Check: the trade grading. Full title: Signal Check Trade Calculator. Menu label: Trade Calculator.
- Beacon Verdict: the result Signal Check returns.
- Beacon Breakdown: the start/sit tool. Full title: Beacon Breakdown: Who Should I Start? Menu label: Start / Sit.
- Beacon Edge: the comparison meter inside Beacon Breakdown.
- Beacon Ranker: the tool for making your own rankings. Menu label: Rankings Builder.
- FAAB Calculator
- Free Agent Finder
- Manager Pulse
- On The Clock: capital T in "The".
- Draft Pulse: the team score inside On The Clock.
- Draft Tracker: the manual draft tool in My Beacon. Not the same as On The Clock.

League pages
- Game Plan: one team's plan. "Blueprint" and "Team Blueprint" are code names and must never be shown.
- Power Pulse
- Positional WAR
- Trade Ideas: the suggested trades page.
- Trade Builder: the league menu group holding Trade Ideas and Build a trade.
- Decisions: the page. "Manager Ledger" is its internal model name.
- Leaderboards, Lineups, Matchups, Teams, Overview

News, season and games
- The Beacon Brief: the news section. "Relay" is one short report. "Brief" is one written edition.
- Season Pulse
- Waiver Wire: the site-wide page.
- Signal Scout, with Signal Streak and Daily Scout Streak
- Would You Rather? with the question mark
- Long Shot

Values
- FF Beacon Values: the value source as a named product.
- FF Beacon value: one player's number.

### Wrong or competing variants in use

N1. Trade calculator, menu name against full name
- "Trade Calculator" at lib/site.ts:76. "Signal Check Trade Calculator" at lib/site.ts:157, lib/tools-catalog.ts:71, lib/breadcrumbs.ts:81.
- Keep: the comment above lib/site.ts:76 says the menu label is the job on purpose. In sentences write "Signal Check" for the brand and lower case "trade calculator" for the kind of tool.

N2. Beacon Ranker has four names
- "Rankings Builder" at lib/breadcrumbs.ts:75 and lib/site.ts:102. "Rankings Builder (Beacon Ranker)" at lib/site.ts:200. "Beacon Ranker: Custom Rankings" at app/page.tsx:152. "Beacon Ranker: Custom Rankings Builder" at lib/tools-catalog.ts:141.
- Use "Beacon Ranker" in text and one full title everywhere: "Beacon Ranker: Custom Rankings Builder". The menu label may stay.

N3. Start/sit has five spellings
- "Start / Sit" at lib/site.ts:81, lib/breadcrumbs.ts:83, app/about/page.tsx:301. "Start/Sit" at app/tools/who-should-i-start/page.tsx:518 and page-helpers.ts:45. "start/sit" at app/page.tsx:147. "start or sit" at lib/tools-catalog.ts:87. "Start / Sit (Beacon Breakdown)" at lib/site.ts:173.
- Use "Start / Sit" for the menu label only, "start/sit" as an adjective in sentences ("start/sit tool"), and "start or sit" as a verb ("should you start or sit him").

N4. League Pulse against Sleeper League Pulse
- "League Pulse" at lib/breadcrumbs.ts:79, app/about/page.tsx:193, app/games/page.tsx:123. "Sleeper League Pulse" at lib/site.ts:68, app/about/page.tsx:281, app/tools/on-the-clock/feature-off-notice.tsx:23.
- Use "Sleeper League Pulse" for the tool's title, menu row and first link on a page, then "League Pulse".

N5. The reader's own saved boards have three names, and share one with the public rankings
- "Rankings Boards" at lib/nav-tree.ts:288 and lib/breadcrumbs.ts:66. "My Rankings" as the page title at app/my-beacon/rankings/page.tsx:16 and lib/guide/registry.ts:113. "Ranking boards" at app/privacy/page.tsx:202 and app/terms/page.tsx:266.
- The public page is also called "Rankings board" at app/about/page.tsx:187, app/my-beacon/page.tsx:88 and "Rankings Board" at lib/site.ts:151 and 590. app/my-beacon/page.tsx uses "Rankings boards" (line 62, the reader's own) and "Rankings board" (line 88, the public one) on one page.
- Use "My Rankings" for the reader's own page and "rankings boards" for the boards on it. Use "Rankings" for the public page.

N6. My Sleeper Leagues
- "Sleeper Leagues" at lib/nav-tree.ts:274 and lib/breadcrumbs.ts:67. "My Sleeper Leagues" at app/my-beacon/sleeper-leagues/page.tsx:22 and lib/guide/registry.ts:105. "Sleeper leagues" in app/my-beacon/page.tsx.
- Use "My Sleeper Leagues" so the menu, the trail and the page heading match.

N7. Account and profile pages
- Menu "Profile" and "Account" (lib/nav-tree.ts:316 and 323). Page titles "Edit Profile" (app/my-beacon/profile/page.tsx) and "Account Settings" (app/my-beacon/account/page.tsx).
- Use "Profile" and "Account" in both places.

N8. Game Plan, singular and plural
- "Game Plans" at components/league-shell/nav-items.ts:89. "Game Plan" at components/league-shell/jobs.ts:84. The switch note says "My Game Plan" at lib/site-layout/default-settings.ts:255 (admin only).
- Use "Game Plan" as the menu label. "Game Plans" is right only when counting several.
- Lower case "game plan" at components/commerce/review-strip.tsx:67 and 68 describes the paid Personal Team Review, so a buyer can read it as the Game Plan page. Write "Get a written review of your team".

N9. Trade Builder, Trade Ideas and Build a trade
- "Trade Builder" at components/league-shell/jobs.ts:76 is a menu group that opens Trade Ideas. "Build a trade" is the builder itself at components/league-shell/nav-items.ts:163 and components/trade-builder/league-trade-builder.tsx:59. "Trade Builder" is also a view inside On The Clock at app/tools/on-the-clock/room-views.ts:15.
- Keep the menu names (the comment in jobs.ts says the plan fixes them). In sentences write "Trade Ideas" for suggestions and "Build a trade" for the builder.

N10. Would You Rather? without its question mark
- app/games/would-you-rather/would-you-rather-client.tsx:279, 300, 314, 354 and 477, and the admin menu at lib/nav-tree.ts:466.
- "Would you rather?" at lib/would-you-rather/discord.ts:221 is a Discord post. Use "Would You Rather?" when it names the game.

N11. Free Agent Finder in sentence case
- "Free agent finder" at app/waiver-wire/page.tsx:1316 and app/api/og/page/[key]/route.tsx:282, "free agent finder" at app/waiver-wire/page.tsx:345.
- Use "Free Agent Finder".

N12. FF Beacon Values capitals
- "FF Beacon Values" at app/tools/trade-calculator/signal-check-builder.tsx:463. "FF Beacon values" for the same source at app/tools/on-the-clock/draft-grades.tsx:54, app/leagues/[league_id]/transactions/page.tsx:494, components/trade-ideas/trade-verdict.tsx:668, components/player-profile/trades-tab.tsx:149. "FF Beacon Value" as one player's number at lib/breakdown/metrics.ts:140, against "FF Beacon value" at app/tools/on-the-clock/player-spotlight.tsx:413.
- Use "FF Beacon Values" for the source and "FF Beacon value" for a number. Inside the app take the source name from its display_name.

N13. FAAB calculator for chopped leagues
- "Guillotine Calculator" at lib/breadcrumbs.ts:77. "Guillotine and chopped league FAAB calculator" at app/tools/faab/guillotine/page.tsx:128. "guillotine FAAB calculator" at app/tools/faab/faab-form.tsx:486.
- Use "Guillotine FAAB Calculator" in the trail and in links. The long heading may stay because it answers a search.

Checked and clean
- No visible "Blueprint" was found in the search of app/ and components/. Every hit read was a comment, an id, an import or a route.
- "On The Clock" is always capitalized as the product. "On the clock" at app/tools/on-the-clock/command-header.tsx:275, dashboard-panels.tsx:87 and draft-board.tsx:325 means whose pick it is, and is correct.
- "Beacon Plus" is written in full everywhere outside the menu tag.

## 2. One word per idea

T1. Team wins forecast
- In use: "projected wins" (components/trade-ideas/trade-outcome.tsx:382, components/league-schedule/team-season.tsx:316), "expected wins" (app/leagues/[league_id]/power-pulse/page.tsx:590, components/power-pulse/projected-standings.tsx:91, components/faab/impact-grid.tsx:42).
- Use: "projected wins" for a total and "wins added" for a change. Reason: project rule. In impact-grid.tsx the cell reads "Wins added ... expected wins", so the second phrase can go.

T2. Positional WAR and its unit
- In use: "Positional WAR", and "Wins over replacement" as a column title (components/league-war/positional-war-panel.tsx:436, components/league-war/war-dashboard.tsx:181 and 226), while the matching sortable table says "Positional WAR" (components/league-war/war-player-table.tsx, first numeric column).
- Use: "Positional WAR" as the column title and "wins over replacement" once, as the explanation. Never "WAR" alone in visible text, and never for a team figure.

T3. Missing projection
- In use: "No projection" (components/league-lineups/lineup-board.tsx:56), "No projection for this player" (app/tools/on-the-clock/available-list.tsx:543), "No projection yet" (components/league-key.tsx:143), "-" (components/player-profile/projection-outlook.tsx:14, weekly-projections.tsx:39, game-log-table.tsx:216, defender-scoring.tsx:328).
- Use: "No projection". Add "yet" only when one is really on the way.

T4. Missing value
- In use: "No market value" (app/tools/trade-calculator/trade-result.tsx:155), "No market value on file" (app/tools/who-should-i-start/start-sit-card.tsx:497), "No value" (app/my-beacon/draft-tracker/[trackerId]/available-players.tsx:92), "No value from" plus the source (same file, 389), "-" (app/tools/on-the-clock/rosters-rankings.tsx:555).
- Use: "No market value". Reason: project rule.

T5. Missing rank
- In use: "Not ranked" (app/tools/faab/faab-form.tsx:919, components/faab/waivers-free-agent-table.tsx:90), "Unranked" (components/league-blueprint/bits.tsx:44), "-" (components/power-rankings-row.tsx:107, components/team-card.tsx:562 and 901, app/tools/who-should-i-start/market-tab.tsx:162).
- Use: "Not ranked". Reason: plainest, and already the most common in words.

T6. Anything else missing
- In use: "N/A" (app/games/would-you-rather/deep-read.tsx:314, 328, 335 and 347; app/leagues/[league_id]/page.tsx:323 and 324; app/leagues/[league_id]/transactions/page.tsx:450), "n/a" (app/leagues/[league_id]/matchups/page.tsx:729 and most files in components/brief-desk/blocks), "Not available" (components/league-schedule/player-detail-dialog.tsx:15), "no data" (app/games/signal-scout/my-stats-panel.tsx:96), "--" (components/player-profile/accuracy-stat-cards.tsx:121 and 137), "-" (many).
- Use: say what is missing when the reader can use it ("No opponent", "No snap count", "No odds yet"). Otherwise "Not available". Reason: a screen reader may skip a lone hyphen, and "N/A" does not say why.
- In a dense figure column, "None" or "No data" is short enough. Do not fix this by adding a hidden copy next to a visible dash without checking that the visible dash is hidden from screen readers.

T7. A missing figure drawn as zero
- components/league-leaderboards/leader-row.tsx:164 prints "0.0" per game when the figure is null. app/tools/who-should-i-start/league-tab.tsx:290 prints "0.0" points a week when the drop cost is null. app/tools/faab/league-panel.tsx:1104 falls back to "0.0" a week.
- Use: words, or leave the clause out. Reason: project rule. Whether a reader can reach these three states was not tested.

T8. Title chances
- In use: "Title odds" (components/faab/impact-grid.tsx:53, components/trade-ideas/trade-verdict.tsx:387), "Title" alone as a column (components/power-pulse/pulse-rankings-table.tsx, title column), "title chance" (app/tools/on-the-clock/draft-complete.tsx:229), "Championships" for titles already won (components/manager-pulse/report-rail.tsx:102).
- Use: "title odds" for the chance and "titles" for ones won. Reason: shorter, and "title odds" is the majority.

T9. Playoff chances
- In use: "Playoff odds" (components/trade-ideas/trade-verdict.tsx:386), "Playoffs" as a column (components/power-pulse/projected-standings.tsx:104), "Odds" as a column (app/leagues/[league_id]/page.tsx:1683), "playoff chance" (lib/breakdown/metrics.ts:502).
- Use: "playoff odds". A column headed "Odds" must say which odds.

T10. Points per week
- In use: "Pts / wk" (components/power-pulse/projected-standings.tsx:112, app/tools/on-the-clock/draft-pulse-board.tsx:507), "Pts/wk" (components/league-war/war-player-table.tsx:99), "pts/wk" (app/games/would-you-rather/deep-read.tsx:195), "Proj pts/wk" (components/league-war/positional-war-panel.tsx:438), "Points a week" (components/faab/impact-grid.tsx:22), "points per week" (components/league-lineups/roster-moves.tsx:215).
- Use: "points per week" in text and "Pts/wk" in a column title.

T11. Projected, as a column
- In use: "Proj" (components/player-profile/game-log-table.tsx:179), "Proj." (components/power-pulse/pulse-rankings-table.tsx:185, where it means projected record), "Projected" (app/rankings/idp/page.tsx:137), "Projection" (app/tools/who-should-i-start/projections-tab.tsx:521).
- Use: "Proj" for projected points in a narrow table, "Projected" where there is room, and "Proj record" for a projected record.

T12. Rank column
- In use: "Rank" (most tables), "#" (components/power-pulse/pulse-rankings-table.tsx:160, components/beam/beam-answer-card.tsx:64), "#" with a hidden "Rank" (components/manager-ledger/ledger-empty.tsx:220).
- Use: "Rank". Reason: four letters, and "#" is read as "number" or not at all.

T13. Position rank
- In use: "Pos rank" (components/rankings-table.tsx:117), "Pos #" (components/rankings-table.tsx:147, phone sort button), "Pos" meaning position rank (components/league-war/war-player-table.tsx header), "Positional Rank" (lib/breakdown/metrics.ts:169), "Pos." meaning projected finishing position (components/power-pulse/projected-standings.tsx:95).
- Use: "position rank" in text and "Pos rank" in a column. "Pos" means position only.

T14. Tight end premium
- In use: "tight end premium" (app/about/page.tsx:409, app/season/page.tsx:131), "TE premium" (app/rankings/page.tsx:309, app/page.tsx:830), "TEP" (app/page.tsx:1654, app/author/michael/page.tsx:111).
- Use: "tight end premium" on first use, "TE premium" after that. Do not use "TEP" in visible text outside the terms guide. Format names come from the database display name and stay as they are.

T15. Chopped and guillotine leagues
- In use: "chopped", "guillotine", "chopped or guillotine" (app/tools/faab/manual-setup.ts:46, app/tools/faab/page.tsx:176).
- Use: "chopped league" in the league pages, because they already use it throughout. On search-facing pages say "chopped (guillotine) league" once, then "chopped". Keep "guillotine" in the title of the guillotine calculator.

T16. A player nobody has rostered
- In use: "free agent", "unowned" (app/page.tsx:168, app/tools/free-agent-finder/page.tsx:296), "nobody owns" (app/leagues/[league_id]/leaderboards/page.tsx:363), "available", "free".
- Use: "available" as the description and "free agent" as the noun. Reason: both are plain, and they avoid talking about owning a person.

T17. The person who runs a team
- In use: "manager" almost everywhere, and "owner" at app/my-beacon/draft-tracker/[trackerId]/draft-room.tsx:229 and 366, components/trade-builder/league-asset-picker.tsx:123 and 201, components/trade-ideas/trade-builder.tsx:941 and 1019, components/league-blueprint/calls-panel.tsx:213.
- Use: "manager". For a draft pick write "the team the pick came from" or "original team". "League mate" is two words.

T18. Signing in
- In use: "Sign in" (site-wide, including /login), and "Log in" or "sign up or log in" at app/tools/custom-rankings/finished-summary.tsx:116 and 138, app/tools/custom-rankings/guest-cap-dialog.tsx:48, 64 and 70, app/tools/custom-rankings/wizard.tsx:327.
- Use: "Sign in" and "Create a free account".

Words that already agree, or differ for a reason
- Sync and refresh. "Sync" brings a league or draft in from Sleeper. "Refresh" gets newer data for something already here, as in "Refresh from Sleeper". "Reload the page" is the browser. "Retry" and "Try again" are both on buttons (components/league-load-error.tsx:44 against app/error.tsx:63): prefer "Try again".
- Injured reserve and taxi squad. Spell out in headings and sentences. "IR", "TX" and "BN" are only slot codes (components/league-lineups/lineup-board.tsx:455).
- Value, market value, trade value. "Value" is fine as a column title. "Market value" is what a source says a player is worth. Use "trade value" only on trade pages.
- Waivers. "Waiver Wire" is the site page and the league menu group. "Waivers" is the section inside a league (components/league-shell/nav-items.ts:157).

Times and dates
- A time of day always shows the zone label that lib/datetime.ts prints. Never type ET, EST or EDT.
- No hardcoded ET, EST or EDT was found in visible site text. Hits were comments and variable names.
- "Midnight Eastern" with no exact clock time is acceptable. Its wording varies: "midnight Eastern" (app/games/long-shot/how-it-works.tsx:16), "Eastern time" (app/games/signal-scout/written-sections.tsx:124), "Eastern Time" (app/games/signal-scout/signal-scout-client.tsx:719 and 766, how-it-works.tsx:176 and 181). Prefer "Eastern time".

Sources
- Show the source's display name, never its slug. FAAB shows "-" when the source name is missing (app/tools/faab/faab-form.tsx:829, 837, 912, 921 and 936). Write "Source not available".

## 3. Column title abbreviations

The rule
- A short title is allowed when the full term is the header cell's accessible name, or sits in a control a keyboard can reach.
- Preferred: visible short text marked aria-hidden, plus a visually hidden full term in the same header cell. Pattern to copy: components/league-war/war-player-table.tsx, where the header shows "Pos" and the hidden text gives the position rank wording.
- Also accepted: aria-label on the th. Pattern: the Th helper at components/player-profile/defender-scoring.tsx:246. Its "title" prop becomes aria-label, not a hover tooltip.
- On a sort button, the accessible name should still contain the visible words, so voice control works. "Pts/wk" with the name "Sort by projected fantasy points per week" does not.
- A title attribute alone is not enough: it needs a mouse. Example: components/power-pulse/pulse-rankings-table.tsx:178.
- This is for title words only. Never draw a figure twice, one hidden and one visible.
- A sighted reader needs the full term too. Put unusual ones in the table's key or helper line.

Short form, then full term
- Pos: Position
- Pos rank: Position rank
- OVR: Overall rank. Prefer "Overall" where it fits (components/rankings-table.tsx:101 and 389)
- Proj: Projected points
- Proj record: Projected record
- Pts: Fantasy points
- Pts/wk: Points per week
- PPG: Points per game
- PPR/G: PPR points per game
- +/-: Points above or below the projection
- Wk: Week
- W3: Week 3
- Opp: Opponent
- G: Games played
- G 20+: Games with 20 or more defensive snaps
- Snap%: Share of team snaps
- Win %: Chance to win
- Beats proj: How often he beats his projection
- Pts over repl.: Projected points above a replacement player
- Wins/wk: Positional WAR per week
- Rank 30d: Rank change over 30 days
- Value 30d: Value change over 30 days. The phone form "Val 30d" (components/rankings-table.tsx:140 and 150) needs the same full name
- Gap: Value drop to the next player at the position
- ADP: Average draft position. Name the source, as in "Sleeper ADP"
- 75th and 90th: 75th percentile bid and 90th percentile bid. Better: "1 in 4 paid more" and "1 in 10 paid more", already used at app/tools/faab/market-stats.tsx:485 and 488
- Cmp: Completions
- Att: Pass attempts
- Car: Carries
- Tgt: Targets
- Rec: Receptions
- Pass Yd, Rush Yd, Rec Yd: Passing, rushing, receiving yards
- Pass TD, Rush TD, Rec TD: Passing, rushing, receiving touchdowns
- INT: Interceptions
- Tkl: Tackles, solo and assisted
- TFL: Tackles for loss
- QB hit: Quarterback hits
- PD: Passes defended
- FF: Forced fumbles. Take care: it also reads as "FF Beacon" or "fantasy football"
- FR: Fumble recoveries
- TD (defender table): Defensive touchdowns
- QB, RB, WR, TE, K, DL, LB, DB: position names, spelled out in the accessible name when the column is about a position
- FAAB: Free agent acquisition budget, explained once on each page that leads with it
- IDP: Individual defensive players, explained once on each page

Headers found with no full term in the header cell
- components/player-profile/game-log-table.tsx:162 to 182: Wk, Opp, Snap%, Proj, +/- and the stat columns. The defender version of the same table has full names.
- components/player-profile/stats-tab.tsx:311 to 322: G, PPR/G and the stat columns
- components/rankings-table.tsx:100 to 122: OVR Rank, Pos, Pos rank, Gap, Rank 30d, Value 30d. The hidden caption explains some of them, but a sighted reader does not get it.
- components/power-pulse/projected-standings.tsx:95 and 112: Pos., Pts / wk
- components/power-pulse/pulse-rankings-table.tsx:160 and 185: #, Proj.
- components/league-war/positional-war-panel.tsx:430 to 439: Pos, Pts over replacement, Proj pts/wk, Replacement pts/wk
- components/league-war/war-dashboard.tsx:178 and 224: Pos
- components/league-lineups/lineup-board.tsx:351 and 363: Proj, Beats proj
- components/league-blueprint/lineup-table.tsx:53: Pos rank
- app/waiver-wire/waiver-figures.tsx:116 and 117: 75th, 90th
- app/tools/on-the-clock/draft-pulse-board.tsx:507: Pts / wk
- components/trade-ideas/impact-weeks.tsx:233 to 239: Win %
- components/brief-desk/blocks/value-movers.tsx:153 and format-toggle.tsx:88: Pos

Good examples: app/tools/on-the-clock/available-list.tsx:373 to 400, components/player-profile/defender-scoring.tsx:289 to 300 and 398 to 410, components/season-pulse/leaders-board.tsx:442.

## 4. Style rules

Case
- Sentence case for headings, buttons, labels and column titles. Capitals only for the names in section 1 and real names.
- One heading differs from itself: "Power Rankings" at app/leagues/[league_id]/page.tsx:1577, 1617 and 1810 against "Power rankings" at app/tools/on-the-clock/rosters-rankings.tsx:192. It is not a product name, so use "Power rankings".
- Other Title Case labels to bring down: "Overall Rank", "Positional Rank", "30-Day Trend" and "Recent Production" in lib/breakdown/metrics.ts; "Discord Invite" at app/join/page.tsx:88.
- Menu rows use Title Case as a set (lib/nav-tree.ts). Leave them unless the owner decides to change the whole menu.

Characters
- Straight quotes and apostrophes. No em or en dashes, ellipsis characters, middle dots or non-breaking spaces. Rewrite the sentence.
- A search of app/, components/ and lib/ for the literal characters and their HTML codes found none in visible copy. The hits are code that removes or detects them. Text stored in the database was not checked.
- Three typed periods appear on busy buttons ("Refreshing..." at app/tools/on-the-clock/league-picker.tsx:166). They are legal ASCII. "Refreshing" alone is cleaner, and other buttons already do that.

Spelling
- American English: canceled, color, analyze, favorite. The stored value "cancelled" is a database word and is shown as "Canceled" (lib/commerce/transitions.ts:105). Do not rename stored keys.

Plain words
- Short sentences. One idea in each. Lead with what the reader gets or must do.
- Cut: just, simply, really, actually, basically, very, easily, please.
- No invented claims or adjectives where a number would do.
- Follow the banned word list in the owner's writing rules (no "leverage", "seamless", "unlock", "robust" and so on). Avoid "not X, but Y" frames and lists of three adjectives.
- Say "you" and "your team". Say "we" for FF Beacon.
- A link or button says where it goes or what it does. Never "Click here", "Learn more" alone or "Submit".
- Do not tell people to click, tap or look. "Choose", "open" and "select" work for everyone.
- Helper text: one sentence, about 120 characters. Anything longer goes under a disclosure or into a guide.
- Table captions: say what the table holds and how it is ordered. Leave the method out.

Error messages
- Say what happened, whether anything was lost, and what to do next. Example already on the site: "We could not reach Sleeper, so nothing was saved. Try again in a minute." (app/actions/sleeper-handle.ts:187)
- Start with "We could not", not "Something went wrong" and not "Could not".
- Use "Try again." without "Please". Both forms are in use: "Please try again" at app/actions/bookmarks.ts:172 and app/my-beacon/rankings/actions.ts:120, "Try again" in most other actions.
- Vague openings to rewrite: app/actions/trade-impact.ts:167, app/actions/waivers.ts:170, 199, 237 and 256, app/tools/faab/actions.ts:165, 257, 419, 805 and 896.
- No next step given: app/actions/waivers.ts:199, app/tools/faab/actions.ts:165, 257 and 419, app/tools/faab/manual-result.tsx:115.
- Bare technical wording: "Unknown format" at app/tools/faab/actions.ts:356. Write "We do not have that scoring format. Pick another one."

Empty states
- Say what will be here, why it is empty now, and the one thing to do. Never call a failed load empty: "Sleeper did not answer" and "No leagues found" are different messages.

## 5. The 20 longest helper descriptions

Measured from text written as one unbroken piece in the code. Guides, legal pages, page metadata, written explainer sections, question and answer lists and the home page's personal story were left out. Text split by a variable or a nested component is not measured, so a longer one could exist. The number is an approximate character count. The line is where the element or property starts.

1. 473: components/rankings-table.tsx:295. Hidden table caption that explains tier, gap and movement
2. 423: app/tools/free-agent-finder/page.tsx:414. Why the tool checks every league at once
3. 371: components/league-lineups/season-charts.tsx:390. How a past week's projection is rebuilt
4. 342: app/tools/who-should-i-start/reliability-tab.tsx:144. How missed weeks and recent seasons count
5. 340: components/waiver-wire/percent-explainer.tsx:66. Why bids are shown as a percent
6. 326: app/page.tsx:984. What an FF Beacon value is
7. 319: components/waiver-wire/percent-explainer.tsx:141. Adjusting a bid for money already spent
8. 309: components/league-schedule/schedule-empty.tsx:80. Why a chopped league shows head to head results
9. 302: components/league-schedule/schedule-empty.tsx:139. What cannot be known until weeks load
10. 301: app/leagues/[league_id]/game-plan/page.tsx:590. Who can see a shared picture and for how long
11. 292: app/page.tsx:181. On The Clock card
12. 282: components/trade-ideas/trade-builder.tsx:1019. What Early, Mid and Late picks mean
13. 282: components/trade-builder/league-asset-picker.tsx:201. The same text again: change both together
14. 276: components/beam/beam-chat.tsx:450. What BEAM can answer
15. 276: app/tools/faab/dynasty-section.tsx:113. Why dynasty bids differ
16. 275: components/waiver-wire/waiver-board.tsx:79. Why the board is empty before roster rates load
17. 264: components/manager-ledger/ledger-empty.tsx:212. Hidden caption on the sample table
18. 260: components/waiver-wire/offseason-board.tsx:408. Offseason explanation
19. 255: app/tools/on-the-clock/draft-complete.tsx:568. What to do after the draft
20. 253: app/leagues/[league_id]/positional-war/page.tsx:232. What Positional WAR reads

Items 10, 17 and 1 carry facts a reader needs (sharing limits, that the sample is made up, what the columns mean). Shorten them without dropping those facts.

## Not checked
- The live site, any rendered page, and how any screen reader speaks these labels.
- Text stored in the database: site guide content, AI prompts, FAAB copy, product names, source and format display names, articles.
- Guides and articles, by instruction. Admin pages were left out of most searches.
- Whether the three null-as-zero fallbacks in T7 can be reached by a reader.
- Emails, Discord posts and share images were only seen when a search happened to match them.
- The variant lists give examples, not every occurrence. Search again before changing a term.
