# MD-T113 fix: all 15 review findings

## Findings

- M1 fixed as the review says. lib/mock-draft/listed.ts stores {on, readAt} under key mock-draft-listed-2 and reads as not listed once the answer is over 15 minutes old. Within 15 minutes of an outage the last answer still shows. Test in lib/listed-tools.test.ts (failed before the fix).
- M2 tests added: search off and on, both header search boxes, SiteFooterWithLayout off and on, about count (new app/about/page.test.tsx). The gates already worked.
- M3 done: the On The Clock, Manager Pulse (both branches), draft guide and cockpit home tests draw the real bar with renderToReadableStream.
- M4, M6, L1 to L5 fixed with the review's words.
- M5: button reworded, not preset. A preset through ?format= would make /mock-draft/new say "Format is filled in from your last draft", which is untrue.
- L6: the bar reads the On The Clock grades switch for my-signal, on-the-clock, manager-pulse and guide-dynasty, and says a line with no grade claim while it is off or unreadable. The review gave no words for that case; they are below.
- L7: no bar when the address names a room. A room opened by click hides it through a small rule in app/globals.css (the intro carries data-otc-intro).
- L8: bar now after the methodology link on On The Clock and the trade calculator.
- L9: no code change. Launch step: turn mock drafts on with the form at /admin/mock-draft, not SQL. Open tabs keep the old menu until reload.

## Final words (kicker "Mock drafts" on all; button "Start a mock draft" unless said)

- home: Get ready for your 2027 dynasty startup / Draft a full dynasty roster with friends or against the computer. Redraft and rookie drafts are coming soon.
- my-signal: Practice your next startup draft / Open a room, send friends the link, and the computer drafts for every team left over. Each team gets a grade at the end. Grades off: the first sentence only.
- on-the-clock: Practice before the real draft / The Mock Draft Room runs a dynasty startup draft on a clock. Its grades use the same scale as On The Clock grades. Grades off: the first sentence only.
- custom-rankings: Try your plan in a draft / A mock draft shows you which players are still there at your pick. Button: Open the Mock Draft Room
- manager-pulse: Now see how you draft / Run a dynasty startup draft and get a grade with the reasons behind it. Grades off: Run a dynasty startup draft against friends or the computer.
- trade-calculator: For a new dynasty league / Practice the startup draft first. The room uses the same FF Beacon values as this calculator.
- draft-tracker: Practice before your next draft / Run a practice startup draft with friends or against the computer.
- rankings: Practice a dynasty startup draft / Draft in a live room. The computer picks for any team nobody takes.
- guide-dynasty: Draft a startup today / Pick a lane and see how your team grades. It is free with an account, and no league is on the line. Grades off: Pick a lane and draft a team. It is free with an account, and no league is on the line.
- guide-superflex: See how fast quarterbacks go / Set a mock draft to superflex and watch the first two rounds.
- guide-draft: Practice with a clock running / The Mock Draft Room is for dynasty startup drafts today. Redraft is coming soon. Button: Open the Mock Draft Room
- guide-rookie: For a new dynasty league / The first draft is a startup, where teams build their whole roster. Practice one now. Rookie drafts are coming soon.

## Checks

- tsc: clean. eslint on touched files: clean.
- vitest on tools, guides, my-beacon, rankings, about, home, admin mock draft, llms, sitemaps, components, listing, nav, layout, lib/mock-draft, guard and naming: the only failures left are in other agents' share card work: components/mock-draft/results/results-share.test.tsx, results-view.test.tsx (2), and lib/mock-draft/page-links.test.ts (components/mock-draft/share/draft-card-page.tsx links to /tools/mock-draft and is not in that test's list).
- Not done: no browser pass (360 px, both editions, the room-open hiding by eye). No build.
