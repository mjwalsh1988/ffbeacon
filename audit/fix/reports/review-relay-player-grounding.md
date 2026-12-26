VERDICT: safe once findings 1 to 5 are fixed. No blocker. The two production cases are stopped as they happened. Finding 1 is a way the same mistake can still be published.

Counts: 0 blocker, 1 high, 4 medium, 7 low.

HOW THIS WAS CHECKED
- Read the diff, every caller, lib/relays/write.ts, held.ts, match-resolution.ts, the moderation screen, the stored prompts.
- npx vitest run lib/beacon-brief lib/relays: 27 files, 504 tests, all pass. The full gate was not run by me.
- Replayed the real matcher and the real grounding check, read only, over the 836 published Relays of the last 60 days, using the AI answers stored on their posts.
- Ran about 40 invented posts through the two rules, and the initials line over all 1,727 posts of 60 days.
- No database write, no source edit.

FINDINGS

1. HIGH. An invented name in a fact label, or in the timeline, is never checked.
lib/relays/grounding.ts 802-805 (timeline: numbers and team pairs only) and 812-821 (labels: team words only).
Scenario: the JSN post. The model writes the headline "JSN records his 11th game with 100 Rec yds this season." and the fact label "Jalin Hyatt" with value "11th game with 100 Rec yds". I ran this: the check returns ok, so it publishes, and render.ts prints the label in bold on the Discord card. The timeline "Jalin Hyatt, Titans, this season" also returns ok. This is a normal shape and not a corner case: the stored prompt says "When a fact is about a second player, his name is the label", and 30 published Relays in 60 days have a linked player's surname in a label. The gap is older than this fix, but the fix promises that an invented name cannot be published.
Fix: add an optional unlinkedNames: string[] to GroundingPost. It holds the players and teams the model named. For each word of 3 or more letters in it that is not in the haystack and not in SKIP_CAPITALISED, fail with check "name" if the word appears in a label or in the timeline. Pass [...ai.players, ...ai.teams] in assessRelay, the re-classified answer in refreshRelayForNativeEdit (through updateRelayText), and ai_result.players and ai_result.teams in recheckStoredGrounding. A hand link puts the words in the haystack, so it still licenses them. Checking every capitalized label word is not the fix; the file comment records that it hid 12 of 18 Relays. Add the two cases above as tests.

2. MEDIUM. A surname passes when the post is plainly about somebody else.
lib/beacon-brief/player-grounding.ts 279. The first-name path calls belongsToAnother; the surname path has no such guard.
All of these return true today: "Chase Young has two sacks." for Ja'Marr Chase; "Chase Brown is active." for A.J. Brown; "Van Jefferson is out." for Justin Jefferson; "Hunter Henry is out." for Travis Hunter; "Josh Allen is out." for Keenan Allen; "Jordan Love is out." for Cam Jordan. If the model returns the wrong man of the pair, he links and licenses his full name, which is the original bug with a shared surname.
Fix, two parts. (a) In the surname test, skip a token when belongsToAnother(tokens, i, ownWords) is true. That closes Chase Young, Hunter Henry and Chase Brown for Ja'Marr Chase. (b) In match.ts, before linking, send the name to review when the post does not have the matched player's first name and does spell in full the name of another candidate in list with the same surname. No new query. That covers Van Jefferson, Josh Allen and Chase Brown for A.J. Brown when the other man is among the 5 candidates. "Hollywood Brown" keeps working.
Not observed: none of the 836 Relays has this error.

3. MEDIUM. The web address and tags still come from the model unchecked.
lib/relays/write.ts 310 (ai.suggested_slug) and 333 (ai.tags). updateRelayText never changes the slug.
Scenario: a held Relay is written with a slug such as jalin-hyatt-11th-100-yard-game. The owner corrects the headline and publishes; the page is live at an address naming the wrong player. It has already happened for teams: vrabel-titans-not-seeking-qb-help is live with a headline that now says Patriots, and micah-parsons-active-cowboys-rams is live with the tag "Cowboys vs Rams". The Aiyuk Relay has the tag "Cardinals".
Fix: with the unlinkedNames words from finding 1, when suggested_slug contains one, build the slug from the headline, or from relay-<suffix> when the headline failed too; drop any tag containing one. In updateRelayText, when a hidden Relay with no Discord card is published for the first time, rebuild a relay-<suffix> slug from the corrected headline.

4. MEDIUM. A follow-up post loses its review rows.
lib/beacon-brief/curate.ts: the follow-up branch of processItem returns after processRevision, before openMatchModeration at line 1800. processRevision never opens the rows, and nothing passes refs.pending to it.
Scenario: a second post about a story names a player or team that is not grounded. If the headline fails the check, the Relay is hidden with its grounding row, but no match row offers the resolved player. If the headline passes (it says "JSN"), the Relay publishes with no player link and nobody is told. The gap is older, but the new rule sends more names down this path and match.ts says they go to moderation.
Fix: pass refs.pending and reviews into processRevision and call openMatchModeration after its writeRelay. Add a test. The backfill also drops pending names; a printed count is enough there.

5. MEDIUM. The review screen gives the wrong reason, beside a one-click button for the wrong player.
components/admin/beacon-brief/moderation-manager.tsx 276. It says the name "could not be confidently matched". For the JSN case the owner would read "Unmatched player: Jalin Hyatt" and a first button "Link Jalin Hyatt (WR - NYG)". Clicking it links him, and the grounding check then passes on "Publish", so the error returns by hand. The post text is on the row, but nothing says that the post does not name him.
Fix: add reason: "not_in_post" | "no_match" | "ambiguous" to PendingReferenceMatch, store it in the moderation row's existing detail column, and for not_in_post show: "The post does not name this player. The AI may have guessed. Read the post before you link anyone." Same for teams.

6. LOW. A linked player's surname can still name a team. team-grounding.ts 82 removes only the full name. "Parker Washington is out. Washington was hurt Sunday." names the Commanders. Fix: when a linked player's surname is a city word, do not count that city standing alone.

7. LOW. An ungrounded team still picks between two players with one name (match.ts 333-341). "Josh Allen is out" plus an invented "Jaguars" links the Jaguars Josh Allen, and a test asserts it. The post does name a Josh Allen, so this is the older rule and not the same bug. Safer: use byTeam only for teams that postNamesTeam accepts, or when one candidate is ranked. It would hold "DeVonta Smith is out"; leave it unless the owner wants it stricter.

8. LOW. Shared initials and shared bare surnames remain a guess (AJB fits A.J. Brown and AJ Barner; "Cook" fits James and Dalvin). In 60 days 7 links rested on a surname with no first name, 1 of those surnames was shared, and it was correct. Accept.

9. LOW. scripts/backfill-relays.ts 285-299 takes article_players and article_teams unchecked. The comment calls them reviewed, but the old matcher auto-linked into them. It never sends to Discord and is not scheduled. Fix the comment, or filter those names through postNamesPlayer and postNamesTeam.

10. LOW. A native edit does not re-match links (refreshRelayForNativeEdit). An old link keeps licensing its name after the edit removes the player, and a player the edit adds is not linked. Older behavior, safe for new names because they fail the check.

11. LOW. The line prints a double period: "OBJ is Odell Beckham Jr..". player-initials.ts 106: strip a trailing period from the name.

12. LOW. rankedPlayerIdSet pages rankings by player_id only, which is not unique, so a page boundary could skip a player. Older code, now also behind the initials line. Add a unique second order column.

JOB 1, THE PATHS
- Live posts, held posts, force-push and the backfill all pass the post text; the argument is required, so a caller cannot forget it.
- checkRelayGrounding has three callers, all in write.ts. Names come from the refs just matched, or from relay_players and relay_teams.
- Native edit: a newly invented name has no link, so the check fails and the Relay is hidden. An admin edit is the same.
- Force-push re-matches and does not reuse stored ids. held.ts linkRelay reuses ai_result.resolved only to finish a Relay already written; a row left from before the deploy could do that once. Negligible.
- Event keys and follow-up matching use grounded ids only, so an invented player can no longer merge a post into the wrong story.
- Manual links are untouched and still license the name.
- Remaining routes for an invented name: findings 1 and 3.

JOB 2, FALSE HOLDS (all acceptable: one click)
Linked: Tua, Hollywood Brown, CeeDee, Kenny Walker, BTJ, St. Brown, O'Connell, accented names, suffixes.
Held: "Sauce", ETN, KW3, "the Eagles QB", jersey numbers, handles that do not spell the full name, "Love is out" at the start of a post.
Weak passes to know about: "in London" for Drake London, "Allen, TX" for Josh Allen. Both need the model to name that player.

JOB 3, TEAMS
"GB vs. NE" is a sound addition. Not letting a player picked by the model's team prove that team is right.
"in Buffalo": in 60 days 6 team links rest only on "in <city>". All 6 are the real opponent in a game played there. Closing it would lose 6 correct links and catch nothing. Leave it. If it ever matters, the smallest fix is to ignore a city after "surgery in", "born in", "trains in" or "from". "He had surgery in Dallas" does allow the Cowboys today.

JOB 4, THE INITIALS LINE
- Data only: a name, no instruction. The post is JSON-encoded, so its text cannot start a new line that imitates it.
- No extra AI call. Read only when a post has a possible token, paged, held 30 minutes, relevance through lib/player-search.ts, never players.status. A failed read costs the line only.
- Over 1,727 posts it fired 4 times: JSN 3, OBJ 1. None was misleading. Tokens such as FAA, FBS, LAA and RIP matched nobody.
- DATABASE STEP: sensible, apply it after the deploy. The last sentence is the useful part. With it, a bare "JSN" is copied as written, passes the check and goes to review with the right player first.

JOB 5, HOLD VOLUME
Of 836 published Relays in 60 days, 1 would be newly hidden because of these rules: c2fe7ee0 (garrett-returns-field-rams), which looks correct. That is about 0.1 percent, or one every two months, plus the two real errors it exists to stop.
Nine extra team review rows would open on 8 Relays (the seven below and Garrett), about one a week. Another 25 or so Relays also have a hand link the matcher does not make, but it did not make those before either: "AJ Brown" never equals "A.J. Brown" in normalizeName. That is the largest source of review work, is not caused by this change, and is worth its own small fix later.
Workable for one owner. Limits of the estimate: some stored AI answers were corrected by hand, and the model may answer differently with the new line.

BUILDER'S AUDIT CLAIMS
- "No other wrong player in 60 days": agreed. I read all the published Relays whose linked full name is not in the post. The differences are suffixes, punctuation, nicknames, typos and names in the quoted text.
- "In all seven the readable text is not wrong": only partly right. The headline and facts are correct in all seven, but relay-card.tsx 113 prints each linked team's full name on the Relay as a link, so readers see the wrong team. The Discord card does not print linked teams.

THE SEVEN TEAM LINKS
Every one shows a wrong or doubtful team name as a link on the page. None has a false headline or fact.
1. 3ad5de4b micah-parsons-elattache-clearance-wednesday: link only. Remove Cowboys (he is a Packer).
2. 49a0dbaa micah-parsons-active-cowboys-rams: STATES SOMETHING FALSE. The web address and the tag "Cowboys vs Rams" say the wrong team. Remove the link and tag. The address needs the owner's decision, because changing it breaks shared links unless the old one redirects.
3. 5dce92ab brandon-aiyuk-out-again-return-timeline-uncertain: STATES SOMETHING FALSE, in the tag "Cardinals" only. The quoted Adam Peters is the Commanders' general manager. Remove the link and the tag.
4. 9390cdea josh-allen-dj-moore-td: link only. Remove Bears.
5. beacdda9 myles-garrett-3-sacks-first-game-week-1: link only. Remove Browns; the post says Rams.
6. c27eb971 bosa-mccaffrey-return-evans-out: link only. Remove Buccaneers; the post calls all three 49ers.
7. ef9587e6 jeffery-simmons-traded-first-round-picks: link only. Remove Eagles. Titans is fair: another Relay from the same day says the Titans traded him to the Bears. Add Bears.
Also: 7eee91cb (Vrabel) now reads correctly, but its web address still says titans. Same decision as number 2.

JOB 6, GENERAL
Types are clean in the code I read. No guard.test.ts or naming.test.ts was touched. No test was weakened: older tests only gained a post that names the player. The JSN and Vrabel tests use the real post wording (JSN without its emoji); the JSN headline is reconstructed, as the builder says. Comments describe the real rule, except the backfill comment in finding 9 and the match.ts statement that finding 4 makes untrue for follow-ups.
