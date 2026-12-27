UI-MOBILE-LEAGUE-AND-MENU: review

Verdict: pass after fixes. Fix 1 and 2 before the push, 3 and 4 with them. No
finding needs the owner.

How it was checked: the diff and the code around it, the compiled Tailwind
output, and a static copy of the header markup and section row measured in
headless Chrome at 320, 360, 390, 430, 640 and 1200 px with system fonts, night
edition. The running site was not opened, no iPhone was used, the day edition
was read from its tokens, and the drawer was checked from its classes only.

FINDINGS

1. Medium. The phone shows the league JOBS twice, and the builder described it
   wrongly.
   Where: components/app-shell/section-subnav.tsx 156 (sticky top row) and
   components/mobile-league-job-tabs.tsx (fixed bottom bar).
   The builder says the league sections appear twice. They do not. The sticky
   top row holds the jobs (My League, This Week, Waiver Wire, Trade Builder,
   Game Plan, sometimes Draft Room) and Refresh. The row under the masthead
   holds the sections of the current job (Overview, Teams, Power Pulse and so
   on). The sections inside the sticky row's pop-outs are display none below lg
   (.ss-subnav-more and .ss-subnav-flyout in globals.css).
   The real duplicate is the sticky top row against the bottom bar: the same
   jobs, both always on screen below 1024 px, as two landmarks ("Section pages"
   and "League jobs"). It existed before this piece. The piece makes it more
   noticeable, because the section row now has the same look as the sticky row.
   Do NOT remove the section row on a phone: outside the menu it is the only
   place those sections are linked.
   Fix: below lg, in a league with the jobs on, do not show the sticky row.
   Nothing is lost: the bottom bar has every job at the same widths, and
   Refresh from Sleeper is in the menu, which opens at the league's own level.
   a. section-subnav.tsx, after `groups` is known:
        const jobRow = groups.some(
          (g) => g.id === LEAGUE_RAIL_SECTION_ID &&
            (g.children ?? []).some((c) => c.id.startsWith("league-job-")),
        );
      Give the nav `className={jobRow ? "ss-subnav ss-subnav-jobs" : "ss-subnav"}`.
      LEAGUE_RAIL_SECTION_ID comes from components/league-shell/jobs.ts. With
      the jobs switch off the ids are different and the row stays, as it must.
   b. globals.css, after the .ss-subnav rules:
        @media (max-width: 1023.98px) { .ss-subnav-jobs { display: none; } }
   c. globals.css 165: `html:has(nav.ss-subnav:not(.ss-subnav-jobs))`, so
      --subnav-h and the scroll padding do not keep room for a hidden row.
      The sticky controls on Lineups and Game Plan read that variable.
   d. The placeholder in the same file holds 48 px. On a path that starts
      /leagues/ give it ss-subnav-jobs too, or the page jumps up on load.
   e. Tests in subnav-flyout.test.tsx: job rows get the class, a flat league
      list and a site section do not.
   Also correct the comment at league-shell.tsx 175 to 178, which says the
   sub menu holds the sections at every width and that there is no second one.

2. Medium. The first tab does not line up with anything above it.
   Where: components/league-shell/section-strip.tsx 65 to 69.
   When the row overflows, the hidden left arrow still takes 16 px. Measured at
   390 px: the league field, Open league and the rule start at 16 px, and the
   word Overview starts at 32 px. A sighted reader sees the tabs indented from
   the column, the kind of misalignment the owner complained about.
   Fix: lay the arrows over the row in place of giving them columns.
   - Box: add `relative`.
   - Each arrow: `pointer-events-none absolute inset-y-0 z-10 flex items-center
     bg-ground text-ink`, with `left-0` or `right-0`. Render the left one only
     when edges.left is true and the right one only when edges.right is true.
   - List: add `scroll-px-6`, so a link reached by keyboard is not left under
     an arrow.
   - `overflow` in the state and the effect at line 59 are then not needed.

3. Low. On a desktop the row can now hide links that used to wrap into view.
   Where: section-strip.tsx 73.
   The seven My League links need about 700 px. Beside the sidebar a 1024 px
   window leaves 684 px, so the last link is cut off, and a mouse user gets a
   scrollbar between the accent bar and the rule (the row grows from 49 to
   59 px). Before, the links wrapped.
   Fix: add `lg:flex-wrap lg:overflow-visible` to the list. Then no arrow or
   scrollbar appears from lg up, and every section is visible.

4. Low. Two of the promises have no test.
   Where: league-header-actions.test.tsx 22 to 26, section-strip.tsx.
   "Not rounded" checks for a class name, but what squares the field is the
   border-radius line in globals.css. Removing it would pass every test.
   Fix: assert `border-radius: 0` in the .ss-field rule, the way
   components/app-shell/subnav-link-layout.test.ts reads the CSS. Move the edge
   arithmetic in SectionStrip.measure to a small pure function and test the
   start, middle, end and no-overflow cases.

5. Note, no change needed. If the browser refuses the clipboard, the fallback
   field takes a full line and Save drops under it on a phone. Rare, still in
   reading order, and nothing is lost.

THE TWO OWNER QUESTIONS

- "The phone shows league sections twice": not true as written. Keep the
  section row. Remove the real duplicate with finding 1.
- "Desktop tab restyle": keep it, with finding 3. What changed: outlined
  buttons, the current one filled, are now a ruled row with the current one bold
  over an accent bar. It is the style Season Pulse and the Waiver Wire playbook
  already use, and it separates page links from the boxed filters lower on the
  page. The rest of the desktop header is the same: Switch league, Copy link
  and Save measured 44 px tall, in one line, 8 px apart.

PART A, WHAT A SIGHTED READER SEES NOW

Under the league name: the words Switch league, a square field the full width
of the column with one down arrow, then one row with a wide Open league button
and two square buttons, Copy link and Save. Below the league facts is one line
of section names with a rule under it and an arrow where more exist.

Measured: field, Open league, Copy link and Save are all 48 px tall, 8 px apart,
radius 0. The left and right edges of the two lines match exactly.
- 360 px: both run 16 to 344. Open league is 216 px wide, the squares 48.
- 390 px: both run 16 to 374. Open league is 246 px wide.
- 430 px: both run 17 to 413. Open league is 284 px wide.
- 320 px also holds. No width scrolls sideways.
- Tabs are 48 px tall and at least 44 px wide.
The list a phone opens for the field is the phone's own and cannot be styled.
The desktop trigger, panel and items were already square.

PART B, THE BORDERS

Muted to the soft rule: the line under every nav row and every Back row.
Removed: the box around an idle icon (transparent, same size, no shift).
Lowered from full ink to the mid rule: Close, the edition switch, Sign out.
Still visible at the mid rule: the drawer's right edge, the 3 px lines under
the header and above the footer, the source and format menus, and a new line
under the section title at levels two and three.
Full ink: only the current row's left edge and its filled icon.
This matches the rule hierarchy at the top of globals.css: soft between rows,
mid for sections and controls. It is what the owner asked for.

ACCESSIBILITY

- Reading order, the single h1, heading levels, names, roles, aria-expanded,
  aria-controls and aria-current are unchanged. The new arrows are aria-hidden.
- The focus trap, Escape and return of focus in the menu are untouched.
- Every tab is a real link, so the row works by keyboard. The current one is
  scrolled into view without moving the page. The focus ring is drawn inside
  the link, so the row does not clip it.
- The soft rule is 1.7 to 1 at night and 1.4 by day, and is never the only sign
  of anything: the current row also has an ink edge, a wash, bold text, a filled
  icon and aria-current. Control borders use the mid rule, 3.7 to 1 in both.

DESIGN RULES AND OTHER PAGES

- Theme tokens and ss- classes only. No hardcoded color, card or gradient.
- The team chant band and the logo are not touched.
- The field follows the edition. The radius line in .ss-field reaches every
  field on the site and only removes phone rounding.
- .ss-subnav-link itself did not change, so the other tab rows are the same.
  CopyLinkButton's className is optional, so its other callers are the same.
  NavLevels is used only by the phone drawer, so the desktop nav is the same.

CHECKS RUN

- npm run typecheck: clean.
- eslint on the piece's 12 TypeScript files: clean.
- npm test --silent for components and app/leagues: 227 files, 1767 tests pass.
- Tailwind compile: every new class is generated, and the phone sizes override
  the 44 px defaults.
- No code changed, no database access, nothing staged or committed.
