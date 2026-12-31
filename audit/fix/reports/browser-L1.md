Browser check, Low wave 1. Production build on port 3210, night edition, signed out (127.0.0.1) except one home page read while signed in (localhost).
Widths: desktop 929 (main tab) and 1300 (popup); phone 360 content width for players, player page, privacy, terms, guides, home, bylines and rankings. Login, search, donate, games, plus and league pulse were checked at 344 content width (a 375 popup with a scrollbar), which is stricter than 360.
Popup results are DOM measurements, not pictures. Console errors were read in the main tab at desktop width only. No screen reader was used.

1. /players: PASS. Six position headings, 697 plain name links, smallest 44 px, breadcrumb present, home footer has a Players link, player page breadcrumb "Players" is a 44 px link to /players. One h1, no skipped level, no overflow, no console error.
2. Player page (Josh Allen): FAIL at 360 only (1 px horizontal scroll). Masthead, 30-day wording ("over the last 30 days", "30-day band") and "2026 to date" all correct; no visible loading text.
3. /privacy and /terms, policy notice: PASS. "Effective December 30, 2026", one h1, no overflow, Dismiss is 44 px tall, named "Dismiss the policy change notice", focus stays on body at load, dismissal survives a reload and other pages (focus goes to main after dismiss). Notice links to /privacy and /terms.
4. Email change codes: PASS. done and pending are neutral (ink text, grey rule) inside a polite live region; failed is flare red with role=alert. One h1, no overflow.
5. /guides and bylines: PASS. 13 guide cards, FAAB card says "Nine lessons". "By Michael" is visible after the h1 on /guides/faab-strategy, /season, /waiver-wire, /rankings/idp. The /guides index has no byline (not read as required).
6. /rankings FAQ and cap line: PASS. No "hand-ranked" on /rankings, /rankings/dynasty-ppr-sflex or /rankings/bestball-ppr-std. Dynasty superflex says "Top 500 of 688 players". The /rankings index has no FAQ of its own; the FAQ is on the boards.
7. Header search: PASS. 6 results for "jefferson" announced in a status region, listbox options, Down plus Enter opened the highlighted player (desktop, real keys), Escape closed. Focus returns to the Search button that opened the dialog (the input is removed with the dialog), so "back to the input" does not apply. At 360 the keys were synthetic events: same result.
8. /donate launcher: PASS. Dialog opens with focus on "Close the donation panel", named "Donate to FF Beacon", form shows, Escape closes. Desktop: focus returns to the launcher. Phone: the launcher sits in the Menu and focus returns to the Menu button. Launcher activated with focus plus click() in a popup, Escape as a synthetic key. Nothing submitted.
9. Signal Scout and Would You Rather: PASS. Both load, one h1, no skip, no overflow, no error text, no console error. No round played, no vote.
10. /plus and /plus/example robots: PASS. meta robots is "max-video-preview:-1, max-image-preview:large, max-snippet:-1" on both, no noindex (sales switch is on). /plus/example has no overflow at 360; it overflows 9 px at 344.
11. /tools/league-pulse: PASS. Loads, no Sync button before a username is entered.
12. Headline font: FAIL. h1 font-family is "Big Shoulders", "Big Shoulders Fallback", "Arial Narrow", sans-serif. On a first visit with no cached fonts the page shifted visibly (layout shift 0.358 at 781 ms). No shift on reload.

Fail details

Item 2. Page /players/josh-allen-4984, width 360. document scrollWidth is 361. The third "Last 3 finishes" box (2024 QB2) ends at x 361.3. The first box is now labeled "2026 to date" and takes 118 px, against 80 px for each of the others, which pushes the row past the edge. Likely place: components/player-profile/positional-finishes.tsx line 69 (the row item classes) and its wrapper "flex gap-2 sm:flex-wrap". The defender version (components/player-profile/defender-tabs.tsx) was not checked.

Item 12. Home page, signed out, widths 929 and 360. Swapping the h1 between the two fonts changes its height: 929 wide, fallback 187 px against 281 px loaded (2 lines then 3); 360 wide, 161 px against 215 px. Uppercase headline text at weight 900 measured 1547 px wide in the fallback against 1631 px in the real font (about 5 percent narrow) at 100 px size, so the line breaks differ. Likely place: app/globals.css around line 15, size-adjust 69.5% on "Big Shoulders Fallback" (audit item 1041). Measured on Windows only.

Seen along the way, outside the listed items (not counted as fails)
- Footer links are 23 px tall (32 to 44 px for a few), including the new Players link. Shared footer style.
- The site search input has no label or aria-label, only a placeholder (components/site-search.tsx line 337).
- /login: the period after the "Privacy Policy" link wraps onto its own line at 929 wide.

Cleanup: popups and tabs closed, server stopped. Policy notice was dismissed on 127.0.0.1 only.

## Fixes after the browser check

- Item 2. The overflow was the hero row, not the box named above (the 118/80 px figures belong to the sidebar list, which wraps and is fine). The hero's identity column is about 137 px at 360, so the three boxes were 40 px each and their 49 px position tags spilled out. positional-finishes.tsx: the compact row is now an auto-fit grid below sm (2 boxes, then the third on a second row), unchanged from sm up. Simulated with inline styles on the running build: page scroll width 361 of 361. Test added.
- Item 12. globals.css "Big Shoulders Fallback": size-adjust 69.5% to 73.2%, ascent 141.8% to 134.6%, descent 30.9% to 29.3%. Measured with canvas measureText in Chrome on Windows, real font over Arial Bold, on uppercase headlines: 0.7307 for the home h1, mean 0.732 over 8 strings. Line-count mismatches across 2,769 text/width/size combinations fell from 436 to 185. It is not zero: the two faces have different letter widths.
- Search input. It had only a placeholder. Added aria-label "Search players, articles, and tools", the same name as the Search button.
- Footer links. They were 44 px on phones only (sm:min-h-0). Now min-h-11 and min-w-11 at every width, list spacing removed, logo link 44 px tall. New components/site-footer.test.tsx.
- Donate focus. On phones, Escape in the donate dialog also reached the drawer's own handler, which closed the menu and focused Menu. app-mobile-nav.tsx now ignores keys while another aria-modal dialog has focus, so only the dialog closes and focus returns to Donate. donate-launcher.tsx is unchanged. Safari on iPhone does not focus a tapped button, so focus there may return elsewhere in the menu; a focus call on click broke the launcher's test timing and was left out. No test covers the drawer change.
- Not re-checked in a browser after a new build (no build run): items 12, footer and donate.
