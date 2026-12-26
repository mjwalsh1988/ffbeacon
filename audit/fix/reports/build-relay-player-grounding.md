Build report: a Relay can only name a player the post names

Trigger: the "JSN" post of 2026-12-25 published as Jalin Hyatt.

FILES
- lib/beacon-brief/player-grounding.ts (new): the rule. Pure.
- lib/beacon-brief/player-initials.ts (new): cached initials lookup, the data line, the suggestions.
- lib/beacon-brief/match.ts: matchReferences takes the post text (required argument) and applies the rule. Header rewritten.
- lib/beacon-brief/curate.ts, scripts/backfill-relays.ts: every caller passes the post text and sends the data line.
- lib/relays/grounding.ts: header comments, and exports of helpers now shared. No behavior change.
- Tests: player-grounding.test.ts (new), player-initials.test.ts (new), match-players.test.ts (updated and extended).

A. THE GUARANTEE (built)
An exact name match links only when the post, quoted text or retweeted text names the player by surname, first name, handle or capital initials. Otherwise it becomes a pending player review with the matched player first. The invented name then has no link to license it, so the grounding check fails and the Relay is written hidden with no Discord card.

The production case is a test using the real post wording (emoji removed). The live log's exact headline was not available ("Jalin Hyatt records his 11th game..."), so the test completes it. Result: no link, and the check fails on exactly "Jalin" and "Hyatt". A second test links Jaxon Smith-Njigba through JSN.

Manual links: linkRelayReference and resolveReferenceMatch are unchanged and never reach this rule. A test confirms a linked name still passes the grounding check whatever the post says. It tests the check, not the moderation action itself.

Where I was stricter than the brief, all toward review instead of a wrong link:
- Surnames must be capitalized ("playoff chase" is not Ja'Marr Chase).
- A first name followed by somebody else's surname does not count ("Josh Allen" is not Josh Jacobs). One-letter typos and run-on words are allowed: "Ratler", "Tyon", "Mayefractured" are real posts.
- A team's city or nickname names nobody alone ("Dallas" is not Dallas Goedert).
- Ordinary words at the start of a sentence are not names ("Will he play?", "Love this").

False-positive traps tested:
- Substrings: Browns, Brownlee, chasing, JSNX, letters inside a link, a handle such as @JSN_Reports.
- Initials that are shorthand: TD, QB, IR, NFL, TNF, MVP, SEA, RT, MRI, PA, OUT.
- Lowercase or partial initials; A.J. Green for Aaron Jones; T.J. Hockenson for Trevor Jackson; a post written in capitals.
- "Van" for Kyle Van Noy, "st." for St. Brown, "Jr." for another Jr.

B. TELLING THE MODEL WHO THE INITIALS ARE (built)
The content sent to the model gains one line after the post: "Initials in this post: JSN is Jaxon Smith-Njigba." Only when exactly one ranked player has the initials. Relevant defenders count toward "more than one" but are never named. No extra AI call. The lookup is read only when a post has possible initials, is held 30 minutes per process, and is paged. If it fails, the post is sent without the line.

Two differences from the brief:
- No team or position on the line. The model could copy them into a Relay as facts the post never stated.
- Three or four letters only, not two. The two-letter sets that are unique in live data belong to players nobody shortens (SA is Salvon Ahmed, PD is Payne Durham), so the line would supply wrong names. It is one condition in initialsLine to change back.

When the model answers with bare initials, the players with those initials lead the review suggestions. Nothing is auto-linked.

I did not run the live model with the new line, so whether it now answers "Jaxon Smith-Njigba" by itself is not verified. Rule A does not depend on it.

DATABASE STEP (optional, not applied)
Add to the Relay extraction prompt section (bd_relay_extract_prompt), after the NEVER ADD paragraph:
"INITIALS. When the post is followed by a line that starts with Initials in this post, that line tells you whose initials the post used. Use the full name it gives in the players list and in the headline. It is the one exception to the post being the only source, and it covers the name only. When a post uses initials or a nickname and there is no such line, copy the initials or nickname exactly as the post writes them and never guess the full name."
The last sentence matters most: it addresses the guess that caused this.

C. AUDIT OF THE LAST 60 DAYS (read only, nothing changed)
849 Relays, 1,132 player links. The simple SQL test flagged two, both legitimate:
- 5deec52c-fd67-4ca6-93e8-8fc9cda8a3fd, jaxon-smith-njigba-11th-100-yard-game-nfl-record, "Jaxon Smith-Njigba records his 11th game with 100 receiving yards, tying the most in a single season in NFL history." Linked: Jaxon Smith-Njigba. Post: "More history for JSN this season: 11th game with 100 Rec yds, T-most in a season in NFL history ...". Initials; this is the one corrected by hand.
- 7c54a2bf-cf7b-4507-865a-00be840a21c3, jsn-144-yards-td-third-quarter, "JSN goes for 144 receiving yards and a TD in the third quarter after 11 yards in the first half." Linked: Jaxon Smith-Njigba. Post: "A quarter to remember for JSN ...". Initials, linked by hand.

I then ran the new rule itself over the same links. One link would now go to review:
- c2fe7ee0-ea94-416d-aa49-34a19210badc, garrett-returns-field-rams, "Garrett returns to field for Rams." Linked: Myles Garrett. Post: "Good to have you back out there, @Flash_Garrett". Looks legitimate; the only evidence is a nickname handle.

I also read every link where the full name is not written out in the post (19 links). No other wrong player found. This does not prove that every link where the full name does appear is right.

FOUND: ONE WRONG TEAM (I did not change it; when I checked again it had been corrected to the Patriots by somebody else)
- 7eee91cb-9e1e-4e05-b781-7cc5c7c908d8, vrabel-titans-not-seeking-qb-help, November 16, published, has a Discord card.
- It says "Vrabel says Titans not pursuing outside quarterback help currently." and is linked to the Tennessee Titans.
- The post (AdamSchefter) names Mike Vrabel, "Tommy and Behren Morton" and no team. Both linked players, Tommy DeVito and Behren Morton, are New England Patriots in our data. The Titans came from the model; Vrabel used to coach them.

NOTICED, NOT FIXED
- (Now closed, see TEAMS below.) The same hole was open for teams: a team the model names is matched and then licenses itself in the grounding check. That is how the Titans Relay passed. It needs its own rule, because a team is often legitimately implied (#BUFvsMIN, "Cowboy", the reporter's typo "Charges"). A SQL check of 1,131 team links found this one clear error among 18 whose team is on the card but not plainly in the post. One more, the Rams on garrett-returns-field-rams, comes from the source account and not the text; I did not verify it.
- Two players who share a surname cannot be told apart: if the post says "Brown" and the model names the wrong Brown, he links. The same goes for shared initials (AJB fits A.J. Brown and AJ Barner). The brief's rule allows both; none was found in the 60 days.
- relay_players does not record whether a link was made by hand or by the matcher.

CHECKS
- npx tsc --noEmit -p . : no errors.
- npx eslint --max-warnings 0 on lib/beacon-brief, lib/relays and the backfill script: clean.
- npx vitest run lib/beacon-brief lib/relays: 26 files, 462 tests, all pass.
- Full suite and build not run, per the builder rules. The backfill script was type-checked, not run.

TEAMS (follow-up build)

Files: lib/beacon-brief/team-grounding.ts and team-grounding.test.ts (new), lib/beacon-brief/match.ts, lib/relays/grounding.ts.

The rule. A team the model names is linked, and may license its own words, only when:
- the post, quoted text or retweeted text names it: nickname, short form (Bucs), city with one club, abbreviation in a matchup, an @ or # with the bare nickname (@Titans), or a handle that spells the full name (@buffalobills); or
- it is the current team of a player linked under rule A. With several players, each one's team is allowed.
Any other team goes to review with the resolved team first, and its Discord role is not collected. Manual team links are unchanged and still license the name (tested on the grounding check).

Order of operations. The model's teams are still resolved first and still tell same-name players apart. They are linked last, after the players. A player chosen that way must still pass rule A.

One limit I added to "the current team of a linked player": when two players on NFL teams share a name and only the model's team picked between them, that player does not prove the team. Otherwise the model's guess proves itself. In the 60 days of linked players this affects DeVonta Smith (Eagles WR, Panthers DB) and no other current pair. A post saying only "DeVonta Smith is out" links him, but Eagles goes to review unless the post names the Eagles. Lamar Jackson is not affected, because the other one has no team.

One change to the grounding check itself: "GB vs. NE" now reads GB as a team too, when both sides are team abbreviations. Before, only the second side was read, and a correct Packers Relay (dccd5478-a01c-45d7-ad00-4b55659ddcc9) would have been held back.

Vrabel case, tested with the real post wording: Titans is not linked, no role is collected, review offers it first, and the check fails on Titans and Tennessee. The Relay is written hidden. Behren Morton is still linked.

Other traps tested: New York names neither club; bills, giants, jet, pats as ordinary words; Bill Smith; "12 CAR", "TEN catches"; Pittsburgh Panthers, Arizona State, University of Washington; Dallas Goedert and Parker Washington as player names; a team name inside a link.

60-day audit (read only, nothing changed). 850 Relays, 1,154 team links. Seven published Relays have a linked team that is neither named in the post nor the current team of a linked player. In all seven the headline does not mention the team, and the headline and facts are correct. Corrected after the review: readers do see the wrong team, because the Relay page prints each linked team's name as a link, and two tags are also false ("Cowboys vs Rams" on 49a0dbaa, "Cardinals" on 5dce92ab). On ef9587e6 the Titans are fair, the Eagles are wrong and the Bears are missing. The Discord card does not print linked teams.
- 3ad5de4b-f0c5-45f3-8ce6-f615fab44019, micah-parsons-elattache-clearance-wednesday: Cowboys. Parsons is a Packer in our data.
- 49a0dbaa-df6b-4257-b1ee-234e658b0679, micah-parsons-active-cowboys-rams: Cowboys. Same player. The web address also says cowboys.
- 5dce92ab-a555-4ad8-bd03-de3922343128, brandon-aiyuk-out-again-return-timeline-uncertain: Cardinals. Aiyuk is a Commander in our data.
- 9390cdea-a4d2-4563-a8d5-12511a8619b6, josh-allen-dj-moore-td: Bears. DJ Moore is a Bill in our data.
- beacdda9-8e82-497a-a04f-03ae14f59813, myles-garrett-3-sacks-first-game-week-1: Browns. Garrett is a Ram in our data and the post names the Rams.
- c27eb971-2f23-4ac7-99a4-f8ea728e22f9, bosa-mccaffrey-return-evans-out: Buccaneers. Mike Evans is a 49er in our data.
- ef9587e6-1ac7-45f4-8c4a-be40000be031, jeffery-simmons-traded-first-round-picks: Eagles and Titans. Simmons is a Bear in our data. The Titans may be fair as the team that traded him; the Eagles look wrong.
Player teams are as of today, so a player who moved after his post could look wrong here when he was right then.
Vrabel (7eee91cb-9e1e-4e05-b781-7cc5c7c908d8) no longer appears: it now says Patriots.

What the new rules would have done. I replayed the matcher over the stored model answers for the same Relays. Nine team links would have gone to review: the eight on the seven Relays above, all of which would still have published without them, and the Rams on c2fe7ee0-ea94-416d-aa49-34a19210badc (garrett-returns-field-rams). That one would have been held back for review although it looks correct, because its post names Garrett only as @Flash_Garrett.

Limits that remain
- A city counts even when it is only the place: "in Buffalo" allows the Bills if the model names them.
- A capitalized ordinary word that is also a nickname counts ("Bills are due").

Checks after this build
- npx tsc --noEmit -p . : no errors. npx eslint --max-warnings 0 on lib/beacon-brief, lib/relays and the backfill script: clean.
- npx vitest run lib/beacon-brief lib/relays: 27 files, 504 tests, all pass. Full suite and build not run.

REVIEW FIXES
From review-relay-player-grounding.md. No database write, no migration, no commit.

1 (high), done. Fact labels and the timeline are checked for two kinds of name the post and the links do not license: an NFL team, and any player or team the model named for the post. The names come from the classify answer, from the fresh answer on a native edit, and from the stored ai_result on an admin edit or a publish. A hand link still licenses the name. The field is called modelNames (the review suggested unlinkedNames) because it holds every name the model gave. The reviewer's two cases fail now, and framing labels such as "Practice Status" pass.

2 (medium), done with a limit. A surname that is somebody else's first name no longer counts: Chase Young and Chase Brown for Ja'Marr Chase, Hunter Henry for Travis Hunter, Jordan Love for Cam Jordan. In match.ts a post that has only the surname and spells out another candidate with it goes to review: Van Jefferson for Justin Jefferson. Hollywood Brown still works.
The limit: this needs the other man among the 5 candidates of the name search. I checked the live search: Van Jefferson is there for Justin Jefferson, but Josh Allen is not there for Keenan Allen, nor Chase Brown for A.J. Brown. Those two pairs still link if the model returns the wrong man. Closing them needs one more query, which the review ruled out. The review found none in 60 days. Closed since: see SHARED SURNAME below.

3 (medium), done. The suggested address is used only when it names nobody ungrounded, then the headline, then relay-<suffix>. Tags that name somebody ungrounded are dropped, "JalinHyatt" included. A held Relay with a relay-<suffix> address and no Discord card gets an address from its headline when first published. I did this in setRelayStatus as well as updateRelayText, because linking by hand and then pressing Publish does not go through the edit form.

4 (medium), done. A follow-up post opens its Moderation rows after its Relay is written. A follow-up folded into an earlier Relay opens none, because it has no Relay to link to. The backfill prints a count.

5 (medium), done. Each new row stores its reason in detail. The screen shows the review's sentence for not_in_post, for players and teams, and the link buttons are described by it, so a screen reader reads it with the button. Two players with one name whom the post does not name are not_in_post too. Older rows keep the old wording.

6 (low), done. After Parker Washington, "Washington" alone is not the Commanders.
9 (low), done. The backfill comment now says the article links are unchecked. The links are not filtered.
11 (low), done. One period after "Odell Beckham Jr."
12 (low), done. rankedPlayerIdSet has id as a second order column.
7 (low), left. The review says to leave it unless the owner wants it stricter; it would hold "DeVonta Smith is out".
8 (low), left. The review accepts it.
10 (low), left. Older behavior, and a new name on an edited post fails the check.
"in Buffalo", left as told.

Replay (read only) of the changed rules over the 836 published Relays of the last 60 days. The label and timeline check fails none of them. Three have other name misses, all in fact values, which these fixes do not touch ("Reunites", "Does", "End"). 8 suggested addresses would now come from the headline. 2 Relays would lose a tag. The new surname rule unlinks nobody.

Files changed in this pass: lib/relays/grounding.ts, lib/relays/write.ts, lib/beacon-brief/player-grounding.ts, team-grounding.ts, player-initials.ts, match.ts, types.ts, curate.ts, lib/player-search.ts, scripts/backfill-relays.ts, app/admin/beacon-brief/moderation/page.tsx, components/admin/beacon-brief/moderation-manager.tsx.
Tests: new lib/relays/write.test.ts and components/admin/beacon-brief/moderation-manager.test.tsx; added to grounding, player-grounding, team-grounding, player-initials, match-players and held.

Checks
- npx vitest run lib/beacon-brief lib/relays lib/player-search.test.ts components/admin/beacon-brief: 31 files, 554 tests, all pass.
- npx eslint --max-warnings 0 on the files above: clean.
- npx tsc --noEmit -p . : no error in any file of this work. The last run had 8 errors in lib/manager-pulse tests and app/tools/manager-pulse, which I did not touch and which were changing during the run. Run it again on a quiet tree.
- Not done: full suite, build, the moderation screen in a browser or with a screen reader, the backfill script.

SHARED SURNAME
Closes the gap left in finding 2. No database write, no migration, no commit.

The rule. It applies only when a bare surname is all the post has of the matched player: no first name, full name, handle or initials.
- If the post spells out another man with that surname, the player is not linked. A second sign does not override this, because "Josh Allen is out vs. the Chargers" names a team Keenan Allen could be on. This is stricter than the instruction.
- If a ranked player shares the surname, the link needs a second sign: the post names the matched player's current team (the team rule), or his own position stands right before the surname ("QB Allen", "running back Brown").
- Otherwise he goes to Moderation, first in the list, followed by the ranked players with that surname, then similar names, up to the usual limit. A man the post spells out comes straight after him. The row has a new reason, shared_surname, with its own sentence on the screen.
- If no ranked player shares the surname, he links as before.

The lookup is the 30 minute cached read behind the initials line, now also keyed by surname. A full name reads nothing. If the read fails, the second sign is required, because a failed read does not prove that nobody shares the name.

Limits
- "Ranked" is the rankings membership only. A defender who is not ranked does not count as sharing the surname.
- The second sign is not compared between the men who share the name: "WR Brown" links whichever receiver named Brown the model picked.
- A nickname with a shared surname ("Hollywood Brown") now needs the team or position as well.

Replay (read only), 836 published Relays of the last 60 days: 0 would be hidden, and 0 player links would go to review because of this rule. I checked that the zero is real: 1,085 players matched, 3 of them on a surname alone (Dallas Goedert, Drew Lock, Garett Bolles), and no other ranked player has any of those surnames. Against the live data, Keenan Allen on "Josh Allen is out vs. the Chargers", A.J. Brown on "Chase Brown is active" and Keenan Allen on "Allen is out" all go to review. Patrick Mahomes on "Mahomes is out" and Josh Allen on "The Bills say Allen is out" link.

Files changed: lib/beacon-brief/match.ts, player-grounding.ts, player-initials.ts, types.ts, lib/relays/grounding.ts (one export), components/admin/beacon-brief/moderation-manager.tsx. Tests: match-players.test.ts, moderation-manager.test.tsx.

Checks
- npx vitest run lib/beacon-brief lib/relays lib/player-search.test.ts components/admin/beacon-brief: 31 files, 566 tests, all pass.
- npx eslint --max-warnings 0 on lib/beacon-brief, lib/relays and components/admin/beacon-brief: clean.
- npx tsc --noEmit -p . : 3 errors, all in app/tools/on-the-clock/on-the-clock-client.test.tsx, which I did not touch. Run it again on a quiet tree.
- Not done: full suite, build, a browser or screen reader check.

SECOND REVIEW FIXES
Applies findings 1 to 10 of review-relay-player-grounding-second.md. No database write, no migration, no commit, nothing posted to Discord, no job queued.

1 (high), done. Names in the fact labels, the timeline, the suggested address and the tags are now looked up in the players table (new lib/relays/card-names.ts), and any player found is checked against the post, listed by the model or not. A lone surname of a ranked player in a label or the timeline is checked too. A lookup that fails twice holds the Relay, says so on the Relays page, and drops the suggested address and the tags. Used on a new Relay, an edit and an unhide.
2, done. A first name or initials alone now need a second sign when they fit another ranked player. All four of the review's examples go to review. The review reason is now called shared_name in place of shared_surname, which was never live.
3, done. Full names in the post that contain the short form are looked up among all players, so "Zach Allen" and "Jason Kelce" stop Josh Allen and Travis Kelce. The review suggested reading every player with the surname; this looks up only the names the post spells out. A failed read holds the link.
4, done. A position counts only when the ranked read worked and nobody else it fits plays there. My own test that linked "QB Mahomes" after a failed read now expects review, as the review asked.
5, done. Unhide and Publish anyway queue one Discord card when the post never had one. They do not when a card was or may have been sent, a job is open, the post is over 24 hours old, or Discord is off. The announcement says which.
6, done. A review row says when its Relay is hidden, links to the Relays page, and repeats it after a choice. "Still being written" shows only when the post has neither a Relay nor an article.
7, done. The name search, the teams, the full names and the initials say lookup_failed when they fail. The first three are tried twice and logged. No failure is cached.
8, done. The worker claims a post only while it is unclaimed and stops if another job has it.
9, done. Defender paging is ordered by player, season and season type.
10, done. Tests for the listed gaps, including the announcement and the focus move. A settled row keeps why it was held.

Replay (read only, every write method blocked, none attempted), the 836 published Relays of the last 60 days, whole fix, final code: 2 newly held.
- garrett-returns-field-rams: the post never names the Rams.
- saints-activate-wr-jordyn-tyon: the post says "Tyon". The review found that this one was not matched under the old rules either.
7 more fail even with their stored links, all in fact values, as the review found. 1,085 players linked, the same as before. No link went to review for a shared name, and no read failed.

Limits
- "DK is active" with no team or position goes to review, because Dalton Kincaid and Dawson Knox share the initials. The review listed DK as linking. "JJ", which it says must be held, has the same shape, so one rule cannot do both. It did not occur in the 60 days.
- An unranked defender with the same initials does not count as a rival, so "CMC" still links.
- A label that joins words of two licensed people into a third person's name still passes.
- Coaches and relatives who are not in the players table are still not caught.
- Saving the edit form still posts a first card at any age. Only the two buttons have the 24 hour limit, which is my choice of number.
- A published Relay that is edited while the player lookup is down is hidden until it is saved again.

Files changed in this pass: lib/relays/card-names.ts (new), grounding.ts, write.ts, review-queue.ts; lib/beacon-brief/players-named.ts (new), read-twice.ts (new), match.ts, match-resolution.ts, player-grounding.ts, player-initials.ts, types.ts, worker.ts; lib/player-search.ts; app/admin/brief-desk/actions.ts; app/admin/beacon-brief/moderation/page.tsx; components/admin/beacon-brief/moderation-manager.tsx; components/admin/brief-desk/relays-manager.tsx.
Tests: new lib/beacon-brief/match-resolution.test.ts and components/admin/brief-desk/relays-manager.test.tsx; added to write, match-players, player-initials, discord-send, player-search and moderation-manager.

Checks
- npx vitest run lib/beacon-brief lib/relays lib/player-search.test.ts components/admin: 45 files, 646 tests, all pass.
- npx eslint --max-warnings 0 on the files above: clean.
- npx tsc --noEmit -p . : no errors.
- Not done: full suite, build, a browser or screen reader check, a real Discord send.
