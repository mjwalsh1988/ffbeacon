Live check R5 (2026-12-30): Vercel firewall change and checks on ffbeacon.com

Rule before
- Project ffbeacon, Firewall, custom rule "Allow share images" (id rule_allow_share_images_FJFJPO)
- Description: empty
- Enabled: on
- One condition: Request Path, Matches expression,
^/api/og/(faab|start-sit|trade/[^/]+|breakdown/[^/]+/[^/]+|league/[0-9]+|team/[0-9]+/[0-9]+|matchup/[0-9]+/[0-9]+/[0-9]+(/share)?)$
- Then: Bypass
- Order: second to last of 19 custom rules (after "Allow crawler files and icons", before "Allow brief cache clear")

Rule after (read back after publish and a fresh page load)
- Name, description, single condition type, operator, action (Bypass) and position: unchanged
- Value, equal character for character to the report's expression (compared in script, 377 characters):
^/api/og/(faab|start-sit|join|trade/[^/]+|breakdown/[^/]+/[^/]+|brief/[^/]+|relay/[^/]+|player/[^/]+|rankings/[^/]+|signal-check/[^/]+|manager-pulse/[^/]+|guide/[^/]+|page/[^/]+|waiver-wire/[^/]+|league/[0-9]+|team/[0-9]+/[0-9]+|matchup/[0-9]+/[0-9]+/[0-9]+(/share)?|war/[0-9]+|decisions/[0-9]+|power-pulse/[0-9]+|leaderboards/[0-9]+(/[^/]+)?|blueprint/[0-9]+/[0-9]+(/share)?)$
- Published; no staged changes remain. No other rule or setting touched. The "Bypass Rule" notice on save (bypass does not skip system mitigations) was confirmed with Save Rule, "Don't show again" left unchecked.

Firewall effect (curl, no browser cookie)
- PASS: page/home, player/pat-bryant-12492, guide/fantasy-football-terms, rankings/dynasty-ppr-tep-sflex and join under /api/og each 200 image/png; /rankings page 429.
- NOT CHECKED: pasting links into Discord and X (step 2 of the build report).

Live checks (signed-in session)
1. PASS: FAAB, no league picked (manual setup). Justin Jefferson: "Bid 18 FAAB", 62% chance to win, "Worth up to 86 FAAB to you. Above that, let him go.", "Adds about 7.3 points a week over 1 week. Spend. 18 gets it done; 86 is where even this stops being worth it." Brandon Aubrey (K): "Bid 6 FAAB", 63%, "Worth up to 8 FAAB to you.", "Adds about 0.9 points a week over 1 week. 6 should win him. Above 8 you are overpaying, and letting him go is the right move." Neither showed "No weekly projections for this player right now". Both say the bid counts week 17 only.
2. PASS: who-should-i-start, "jef", Down twice: second suggestion (Jeff Wilson) aria-selected, solid fill rgb(237,238,233), text rgb(18,16,25).
3. PASS: /privacy shows "Effective December 30, 2026" and "Questions you send through the guide: deleted 12 months after we publish an answer or decide not to."
4. PASS: og:image of /, /players/pat-bryant-12492, /guides/fantasy-football-terms and /rankings each 200 image/png (same-origin fetch).
5. PASS: /guides/how-ff-beacon-works loads, Signal Guide panel opens with entries; header search "Jefferson" returns players.
6. PASS: league 1312224160876863488 Overview, Lineups, Matchups, Decisions, Transactions load; no error message in page text.
7. PASS: no console errors or exceptions on faab, who-should-i-start, privacy, home, player, rankings, guide page and the five league pages. Failed network loads are not listed by that tool and were not checked separately.
