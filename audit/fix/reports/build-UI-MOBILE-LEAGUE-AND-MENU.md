UI-MOBILE-LEAGUE-AND-MENU: phone cleanup of the League Pulse header and the slide-out menu

Part A: top of a league page at 390 px

Before: the league picker was a browser-styled select that phones round off.
Under it, "Open league" was full width of a narrower column, a small Copy link
square hung at its right, and the Save square sat further right, centered on
the whole block and pulled out by a negative margin. Below the masthead the
section links were outlined buttons that wrapped onto several ragged lines.

After: "Switch league", then a square field the full width of the page with one
down arrow, then one row: Open league takes the width, Copy link and Save are
48 px squares beside it. Field and row share the same left and right edges, are
all 48 px tall, and are 8 px apart. The section links are one line with a rule
under it, the current one bold with the accent bar, and a small arrow at
whichever end has more. The current section is scrolled into view on load.
With no other leagues, Copy link (with its words) takes the width beside Save.

Tab pattern: the site's own sideways row (the ss-subnav-link style used by the
section sub menu, Season Pulse and the Waiver Wire playbook). It applies at all
widths, so desktop gets the same underlined row in place of the outlined
buttons. The rest of the desktop header is unchanged.

Switcher: corner radius is set to zero on .ss-field in app/globals.css, so it
covers every field on the site, not only this one. The native arrow is replaced
on this select only (appearance-none plus a lucide chevron). The list that
opens on a phone is still the phone's own and cannot be styled. The desktop
dropdown was already square and is unchanged.

Part B: the slide-out menu

Before: every row had a mid-strength rule and a 2 px mid-strength box around
its icon, and the Close, edition and Sign out buttons had full-ink borders.
After: rows are separated by faint rules, icons have no box (the current page's
icon stays filled), and the bright lines are the ones between sections.

Border token changes:
- Nav rows and Back rows: border-b-line to border-b-line-soft.
- Idle row icons: border-line to border-transparent (same size, no shift).
- Section name at levels two and three: new border-b border-line underline.
- Close, edition switch and Sign out: full ink to border-line (still 3:1).
- Unchanged: header and footer 3 px rules, drawer right edge, source and format
  menus, the current row (ink left edge, wash, bold, filled icon).

Screen reader

Nothing should change: no change to DOM order, headings, names, roles,
aria-expanded, aria-controls, aria-current, focus order or the menu's focus
trap. The new arrows are aria-hidden. In the header the phone select and button
are still label, select, Open league, then Copy link and Save.

Files
- app/globals.css
- components/app-shell/app-mobile-nav.tsx
- components/app-shell/nav-levels.tsx
- components/app-shell/nav-levels-borders.test.tsx (new)
- components/copy-link-button.tsx (optional className)
- components/league-header-actions.tsx
- components/league-header-actions.test.tsx (new)
- components/league-switcher.tsx
- components/league-shell/league-masthead.tsx
- components/league-shell/league-shell.tsx
- components/league-shell/league-section-nav.tsx
- components/league-shell/section-strip.tsx (new)
- components/league-shell/league-section-nav.test.tsx (class expectation
  updated, one test added)

Checks
- npm run typecheck: clean.
- eslint on the changed files: clean.
- npm test --silent -- components app lib/league: 612 files, 6322 tests pass.
- Tailwind compile: the new max-sm and border classes are generated.
- No database writes. One read-only select: the cockpit switches (league jobs
  is on, so the section row is live).

Not checked
- Nothing was viewed in a browser, at any width or in either edition. Sizes and
  alignment are from the classes, not measured. No iPhone check of the select.
- The row's arrows and scroll-into-view run only in a browser and have no test.
- No lint run of the whole project and no build.

For the owner to confirm
- On a phone the league sections now appear twice in this style: the sticky row
  at the top of the window and the row under the masthead. Dropping one below
  desktop width would be cleaner, but that hides links, so it was not done.
- Desktop section links changed from outlined buttons to the underlined row.

Review fixes (review-UI-MOBILE-LEAGUE-AND-MENU.md, all four applied)

This section replaces what is said above about the sections appearing twice,
about the arrows having columns, and the first owner question. The real
duplicate was the league JOBS, in the sticky top row and in the bottom bar.

1. With league jobs on, the sticky row is display none below lg
   (ss-subnav-jobs), so it is out of the tab order and unannounced. Its scroll
   padding and loading placeholder hold no room there either. Checked first:
   the bottom bar (components/mobile-league-job-tabs.tsx) has every job from
   the same list, with the same names ("free account" and the Plus mark
   included), the same addresses and the same Draft rule, on every /leagues/
   path. Refresh from Sleeper is the one row the bar does not have; it is in
   the slide-out menu. With the switch off the flat row stays. The section row
   under the masthead stays.
   One edge: if the bar's server half fails, it falls back to the site tabs and
   the jobs are reached through Menu only.
2. The scroll arrows lie over the row, each only when there is more that way,
   so the first link starts on the column edge. scroll-px-6 keeps a focused
   link clear of them.
3. From lg the section row wraps, with no arrow or scrollbar.
4. Tests added: the .ss-field border-radius rule, the arrow arithmetic
   (stripEdges), and the job row class, its CSS and the two cases that keep the
   row.

Files added to the list: components/app-shell/section-subnav.tsx,
components/app-shell/subnav-flyout.test.tsx,
components/league-shell/section-strip.test.tsx (new).
Checks after the fixes: typecheck clean, eslint on the changed files clean,
613 test files and 6330 tests pass, Tailwind compile has the new rules. Still
not viewed in a browser.

Noticed, not fixed
- The sticky section sub menu hides its scrollbar and has no "more" arrow.
- The Teams tab's ranking and picks toggles are filters and were left as they
  are.
