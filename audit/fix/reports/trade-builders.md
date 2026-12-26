TRADE BUILDER RESEARCH REPORT

Everything here comes from reading the code and project records. No files were changed, the database was not queried, and nothing was tested in a browser.

SHORT SUMMARY

The site has six trade building screens.

- Two are the older pair: the old trade calculator and the old league trade builder.
- Three are the newer family, made from shared parts: the new trade calculator, the new league trade builder, and a league version of the trade calculator that has no older twin.
- One is separate: the trade builder inside the draft room.

One admin switch, "One trade builder", chooses between the older pair and the newer family. It changes the trade calculator and the league trade builder together. The draft room ignores it.

The most important finding is about that switch. The audit says it is off by default, which is true of the code. But the project log says all five switches in that group, this one included, were turned on in production on December 22, 2026, at your request. I found no later record of it being turned off. So visitors are most likely using the newer builders today, and the older pair is a fallback.

To confirm, open Admin, then Site layout, and see whether "One trade builder" is checked.

The older pair can still appear in two cases: someone unchecks the switch, or the site fails to read the layout settings. In the second case the code falls back to "off", so a brief database fault can show the old builders to a visitor.

THE DECISIONS YOU FACE

Decision 1: which builders to keep.
- Keep the newer family and remove the older pair. Visitors notice nothing if the switch is already on. You lose the ability to switch back.
- Keep both. Every shared fix has to be made twice.
- Go back to the older pair. You lose the league version of the calculator and several screen reader fixes.
- My pick: keep the newer family. It does everything the older pair does, handles missing values and focus better, and is probably what people already use.

Decision 2: when to remove the older pair.
- My pick: first confirm the switch is on, fix the shared bugs in the newer builders, and do one screen reader pass. Then remove the older pair and the switch. The log says no screen reader pass was done on the newer builders when they were built. It also lists sharing and Sleeper import as untested with the switch on. I did not find a later record of either.

Decision 3: the draft room builder.
- My pick: keep it. It is not a duplicate. It works from draft slots and projected players, which the others cannot do. It has its own bugs to fix.

Decision 4: which bugs to fix.
- My pick: fix every bug listed below for the newer family and the draft room. Skip the ones found only in the older pair if you remove it.
- You already approved most of these fixes, but several touch the paused builders. They need your go-ahead before anyone starts.

WHAT A VISITOR SEES

The trade calculator, old or new
- Two sides, Side A and Side B, each with a search box for any player or pick.
- The visitor picks a scoring format, runs Signal Check, and gets a verdict.
- They can make a share link, import a trade from Sleeper, and order a Trade Review if it is on sale.
- No sign in is needed.

The trade calculator with a league, new only
- Two real teams from one league, "You send" and "You receive".
- It opens by itself for a member with a current league, if the Member home switch is also on. Otherwise the visitor enters a Sleeper username under the calculator and picks a league.
- It gives the Signal Check verdict and a link to the full league analysis. No sign in is needed for the verdict.

The league trade builder, old or new
- It is the Trade Builder section inside a league.
- Two real teams, live totals and an Evaluate trade link. The answer appears lower on the same page.

The draft room trade builder
- Pick assets from a drop-down list or press cells on the draft board.
- It then runs Signal Check. Sign in is required.

DIFFERENCES: OLD AND NEW TRADE CALCULATOR

These two are meant to match. Search, prices, limits, sharing, the Trade Review offer and what is sent to the server are the same. The differences are:

- Missing values. In the side lists, the old one can print 0 for an asset with no market value, and 0 as the side total. The new one says "No market value" and says how many assets were not counted. The result panel below is shared and correct in both.
- Picks removed by a redraft format. Both remove them. Only the new one announces how many.
- Focus after Remove or Clear all. The old one loses your place. The new one moves to the next item, the previous one, or the side heading.
- Focus during and after a check. The old one disables the run button, which drops focus. The new one keeps it, and returns to it if the check fails.
- Repeated messages. The new one repeats a message that would otherwise be silent, and says how many copies of a pick a side holds.
- Long names. The old one cuts them short. The new one wraps them.
- League picker. Only the new page has it.

DIFFERENCES: OLD AND NEW LEAGUE TRADE BUILDER

Rosters, prices, the six asset limit and the trade address are the same. The differences are:

- Missing values in totals. The old one says "Total value 0" when a side holds only unpriced assets, and works out a gap against that zero. The new one says "No market value" and "Not compared". The audit did not list this one.
- Full side. The old one disables the Add buttons, so they leave the keyboard order. The new one keeps them reachable with the reason.
- Announcements. In the old one, the page and the open drawer both announce each change. In the new one, only the drawer speaks while it is open.
- Focus after Remove. Lost in the old one, handled in the new one.
- Changing teams. The new one warns in advance that this clears what you receive.
- Remove button. The old one shows an X icon and the new one shows the word Remove. Both have full spoken names.
- Evaluating the same address again. The new one reloads the page. The old link only jumps down the page.
- After evaluating. With the switch on, the page adds a closed "Full Signal Check report" section.
- Tablet layout. The old one goes side by side at 768 pixels, the new one at 1024. Phones stack in both.

DIFFERENCES BETWEEN THE KINDS OF BUILDER

Finding players
- Trade calculator: a live search of ranked players. The box starts at the admin's minimum, normally 4 letters.
- League builders: a drawer listing one team's roster, most valuable first, with a filter on longer lists.
- Draft room: a drop-down of the whole catalog, or the draft board.

Picks
- Trade calculator: type a year, such as 2027, and choose early, mid or late. Dynasty formats only. The same pick can be added many times.
- League builders: only picks the team owns, told apart by original team. Each can be used once. Rounds 5 and later appear with "No market value".
- Draft room: a made pick counts as the player taken. An upcoming pick counts as the player projected there. Future picks use pick values, and general future picks can repeat.

Values and format
- All six price on FF Beacon values, whatever source the reader chose in the header.
- Trade calculator: the reader chooses the format, starting from the header choice.
- League builders: the format comes from the league. The league calculator also says when it is only the closest match.
- Draft room: the format comes from the draft's league, worked out on the server.

What is needed to run
- Trade calculator, league calculator and draft room: at least one asset on each side.
- League trade builder: one asset on either side is enough.

Limits
- Trade calculator: 12 a side by default, set in admin. The screen does not stop you or warn you. The server refuses after you press run.
- League builders: 6 a side, stated on screen.
- Draft room: 12 a side. Anything past 12 is dropped with no message, so the grade can cover fewer assets than the screen shows. The audit did not list this.
- The trade calculator, league calculator and draft room share one allowance of 30 checks a minute. Share links are limited to 30 an hour for members and 3 for guests.

Saved work and sharing
- Trade calculator: the trade is lost on reload. A share link saves a finished verdict as a public page.
- League trade builder: once evaluated, the trade is in the page address. It survives a reload and can be sent to someone.
- League calculator: the address holds the league, not the trade. There is no share link, but the link to the full analysis carries the trade.
- Draft room: the trade survives moving between draft room views. It is cleared by a reload, a new league, or changing between everyone and rookies. No sharing.

What goes to the server
- Trade calculator: the format, player ids and pick descriptions.
- League calculator: the league, both teams, player ids and picks with their original team. The server checks each asset against the stored rosters.
- League trade builder: the trade in the page address. The server checks ownership again.
- Draft room: the draft id, player ids and pick descriptions.
- None of them sends a price. The server always works that out.

If the trade changes during a check
- Trade calculator and draft room: the old answer can land on the new trade.
- League calculator: the late answer is thrown away. This is the behavior the others should copy.

If the connection drops during a check
- Trade calculator, old and new: the whole calculator is replaced by an error page and the trade is lost.
- Draft room: it can stay on "running" until the page is reloaded.
- League calculator: it shows a plain error and keeps the trade.

Empty states
- Trade calculator: "Your verdict shows up here".
- League builders: "Nothing here yet."
- League calculator: also has notices for old rosters and for a league format with no values.
- Draft room: "Nothing here yet", plus notices while values load or when none exist.

KNOWN BUGS BY BUILDER

Numbers are the audit issue numbers. "Not in the audit" marks what I found in this research from reading the code.

Old trade calculator only
- 427: shows 0 for an asset with no market value. This is the skipped issue.
- 597: does not say that it removed draft picks.

Both old and new trade calculators
- 119: an answer can land on a trade that has since changed. A share link or paid review can then hold the wrong trade.
- 281: a lost connection replaces the calculator with an error page.
- 325: "Create share link" can do nothing, with no explanation.
- 1210: a refused share link wipes the verdict on screen.
- 1339: a public link cannot be taken back, and a guest who orders a review gets a public link without being told first.
- 772 and 773: wordy hints and empty message.

Parts shared by both trade calculators
- 282: a failed player search says there are no matches.
- 426: the admin setting for minimum search letters does not reach the search.
- 1288: some admin settings do nothing, including the default format.
- 768, 769, 770 and 771: wordy search and format text.
- Sleeper import panel: 59 reports failed reads as facts, 241 skips the save limit, and 774 to 777 are wording. It is also touched by 325, 1210 and 1339.

Both old and new league trade builders
- 604: pressing Evaluate again drops the Compete or Rebuild choice.
- 1579: a link naming a team not in the league leaves the builder stuck.
- 1214: the page asks for both sides when one is enough.
- 783, 784, 785, 786 and 787: wordy or unclear text.
- 602: the verdict below the builder prints "value 0" for an unpriced pick.
- Issues 604, 1579 and 1214 name only the old file, but the new builder has the same behavior.

Old league trade builder only
- Not in the audit: "Total value 0" for a side with no priced assets.

League calculator
- 275: can use old rosters when a refresh fails. This page does show an old rosters notice, so the effect is smaller here.
- 340: listed in the playoff and transactions sync issue. This page's current code already runs both halves of the sync, so check it before changing it.
- 430: a failed read is not logged.
- 1085: grading makes its reads one at a time.
- 1124: a Sleeper user id in the page address can reach Google Analytics.
- 772, 780, 781, 782, 783, 784, 785 and 787: wording.

Draft room trade builder
- 133: keeps the old projected player after the real pick is made.
- 134: can show the grade for an old trade.
- 290: a failed read can price the trade in the default format without saying so.
- 292: the grade can stay on "running" forever.
- 1488, 1489, 1490, 1491 and 1492: wording.
- Not in the audit: assets past 12 a side are dropped silently.
- Not in the audit: focus is lost after Remove.
- Not in the audit: the drop-down can add a pick with no price, shown as 0. The draft board refuses the same pick.

The shared grading engine
- 228 and 242: a very large trade is not refused early enough.
- 285: a trade can be graded when settings or rules failed to load.
- 429: a format you disabled is still accepted by the server.
- 599: a trade with no verdict can still carry a label such as "Near-even swap".
- 698: "Slow down a moment" does not say how long.
- 762, 765, 766 and 767: wordy result text.

IF YOU REMOVE THE OLDER PAIR

- Issues 427 and 597 go away with no fix needed.
- The switch, its admin checkbox and the two small files that read it can go too.
- The newer builders still borrow some type definitions from the old files, so those must be moved first.
- The newer builders' tests also check them against the old behavior. Those tests should stay, with the old builder's own run removed.

DETAIL: FILE PATHS

Paths are relative to C:\Users\mjwal\OneDrive\Desktop\ffbeacon.

Old trade calculator
- app/tools/trade-calculator/signal-check-workspace.tsx (holds the builder and the import panel)
- app/tools/trade-calculator/signal-check-builder.tsx (zero value bug at 402, 423 to 427 and 441 to 446)

New trade calculator
- components/trade-builder/open-trade-workspace.tsx
- components/trade-builder/open-trade-builder.tsx
- components/trade-builder/open-trade-assets.ts

Used by both trade calculators, in app/tools/trade-calculator
- asset-autocomplete.tsx, league-format-selector.tsx, trade-result.tsx, sleeper-import-panel.tsx, actions.ts, import-actions.ts
- Search address: app/api/signal-check/search/route.ts

League calculator
- components/trade-builder/league-check-builder.tsx
- components/trade-builder/calculator-league-picker.tsx
- app/tools/trade-calculator/calculator-slot.tsx
- app/tools/trade-calculator/league-actions.ts and league-picker-actions.ts
- lib/trade-builder/resolve-calculator-league.ts, load-calculator-league.ts and analyze-league-trade.ts

Old league trade builder
- components/trade-ideas/trade-builder.tsx (zero total at 216 to 229 and 603 to 605)

New league trade builder, in components/trade-builder
- league-trade-builder.tsx
- Shared with the league calculator: use-league-trade.ts, league-trade-assets.ts, league-trade-sides.tsx, league-side.tsx, league-asset-picker.tsx, league-asset-row.tsx, league-totals.tsx
- Shared by the whole newer family: side-group.tsx, asset-row.tsx, run-bar.tsx, builder-live-region.tsx, use-focus-after-remove.ts

Draft room trade builder
- app/tools/on-the-clock/trade-analyzer.tsx, add-asset-dialog.tsx, signal-check-report.tsx
- app/tools/on-the-clock/actions.ts (12 asset cut at 42 and 68)
- lib/on-the-clock/trade-analyzer.ts and trade-assets.ts

Grading engine used by all
- lib/signal-check, with lib/signal-check/run-manual.ts for limits and saving
- The league trade builder reaches it through lib/trade-impact/evaluate.ts and lib/trade-finder-grade.ts

Where each is mounted
- /tools/trade-calculator: app/tools/trade-calculator/page.tsx. The switch is read at 159 and 160. Lines 263 to 280 show the new slot when on and the old workspace when off.
- calculator-slot.tsx: league calculator at 64, new trade calculator at 77, league picker at 79.
- /leagues/[league_id]/trade-ideas with mode=build: app/leagues/[league_id]/trade-ideas/page.tsx. The builder is chosen at 1407 and mounted at 1425. The extra report is at 1723 to 1729.
- Draft room: app/tools/on-the-clock/on-the-clock-client.tsx at 3883. That client is mounted at app/tools/on-the-clock/page.tsx:137, app/leagues/[league_id]/draft/page.tsx:272 and app/my-beacon/draft-tracker/[trackerId]/page.tsx:120. The last two go through app/leagues/[league_id]/draft/draft-room.tsx.

Where the switch lives
- Name in code: cockpit.oneBuilder, stored in the settings column of the site_layout_settings table, row "global".
- Admin control: app/admin/site-layout/site-layout-manager.tsx:662.
- Code default, off: lib/site-layout/default-settings.ts:307.
- Fallback to off on a failed read: lib/site-layout/settings.ts:109 to 125.
- Choice made in: components/trade-builder/choose-open-workspace.ts and choose-league-builder.ts.
- It also hides a "Build this trade with both rosters loaded" link: components/cockpit/league-bar.tsx:100.
- There is no environment variable, and no builder is completely unreachable.
- Record of it being turned on in production: progress.md, entries S5-46 and S5-55, at about lines 19404 and 19448.

Things that look like trade builders but are not
- components/player-profile/mini-trade.tsx only displays a past trade.
- components/trade-finder.tsx suggests trades. You do not build one there.
- lib/trade-analyzer.ts grades past league trades.

DETAIL: TESTS

I read the test files but did not run them.

- Old trade calculator: app/tools/trade-calculator/open-builder-characterization.test.tsx and signal-check-workspace.test.tsx.
- New trade calculator: components/trade-builder/open-trade-builder.test.tsx, which runs the same shared suite plus its own focus, repeat and missing value tests, and open-trade-workspace.test.tsx.
- Old league trade builder: components/trade-ideas/league-builder-characterization.test.tsx.
- New league trade builder: components/trade-builder/league-trade-builder.test.tsx (same shared suite), league-totals.test.tsx, run-bar-link.test.tsx and league-signal-report.test.tsx.
- League calculator: league-check-builder.test.tsx and calculator-league-picker.test.tsx in components/trade-builder, league-actions.test.ts and league-picker-actions.test.ts in app/tools/trade-calculator, and the three test files in lib/trade-builder.
- The switch: choose-open-workspace.test.ts and choose-league-builder.test.ts in components/trade-builder, and lib/site-layout/parse.test.ts.
- Server side of the trade calculator: actions.test.ts, actions-order.test.ts and import-actions.test.ts in app/tools/trade-calculator.
- Draft room: lib/on-the-clock/trade-analyzer.test.ts, lib/on-the-clock/trade-assets.test.ts, app/tools/on-the-clock/actions.test.ts and signed-out-callbacks.test.tsx. The last one tests only the signed-out case on screen, so this builder has the thinnest screen testing.
- Gaps: the audit notes that no test changes a trade during a check in the trade calculators. The shared suite expects a failed search to read as no matches, so fixing 282 means changing that test. Fixing 597 in the old builder also needs a test setting changed.

STILL OPEN

- The live position of the switch, which you or a database read can confirm.
- The items marked "not in the audit" come from reading the code and were not reproduced in a browser.
