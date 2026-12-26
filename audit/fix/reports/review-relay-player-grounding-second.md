VERDICT: safe once findings 1 to 4 are fixed. No blocker. The two original cases are stopped. Findings 5 and 6 are in how a held item is handled; they are older than this change, but this change sends more items there.

Counts: 0 blocker, 1 high, 5 medium, 4 low.

HOW THIS WAS CHECKED
- Read the diff, the new files, the callers, the Discord worker's send guards and the Relays page buttons.
- Ran the real matcher against live data, read only, with every write method blocked: 41 invented posts, and the 836 published Relays of the last 60 days.
- npx vitest run lib/beacon-brief lib/relays lib/player-search.test.ts components/admin/beacon-brief: 31 files, 566 tests, all pass.
- Not done: full suite, build, typecheck, lint, a browser or screen reader check, any run of the live AI model. No source file or database row was changed.

THE TWO ORIGINAL CASES
- JSN to Jalin Hyatt. match.ts 382 finds Hyatt. surnameDoubt returns null, because the post has no "Hyatt" at all. postNamesPlayer at 397 is false, so he goes to review as not_in_post and is not linked. With no link, "Jalin" and "Hyatt" fail the name check in the headline and fact values (grounding.ts 826), and in labels and the timeline (863) when the model also listed him. assessRelay sets the Relay hidden, and write.ts 508 queues a card only for a published Relay. Confirmed with a live run.
- Vrabel to Titans. The team resolves, but Behren Morton's team is New England and postNamesTeam is false (match.ts 438), so the Titans go to review and no role is collected. "Titans" then fails in the headline, values, labels and timeline. NFL team words are always checked, so finding 1 does not reopen this one. Confirmed with a live run.

FINDINGS

1. HIGH. A label or timeline can still carry an invented player when the model leaves him out of its own players list.
lib/relays/grounding.ts 707-739, called at 863.
Only names in modelNames are checked there. Failing example: the JSN post, players ["Jaxon Smith-Njigba"], a correct headline, and the fact label "Jalin Hyatt" with value "11th game". The check returns ok, so it publishes, with "Jalin Hyatt" as the label on the Discord card. The timeline "Jalin Hyatt, this season" also returns ok. In a fact value the same name is caught.
How likely: 44 published labels in 60 days hold a full player name, and 1 of them named a player the model had not listed (Kenneth Walker III on emmett-johnson-start-kenneth-walker-groin-chiefs). He was correct, but it shows the list and the labels do disagree.
Fix: in assessRelay, updateRelayText and recheckStoredGrounding, take every run of two or more capitalized words in the labels and timeline, look those runs up as full names in the players table in one query, and add the hits to modelNames. "Practice Status" matches nobody, so framing labels keep passing. Do the same for the suggested address and tags. If the lookup fails, hold the Relay. Add both cases above as tests.

2. MEDIUM. Shared initials and shared first names link with no second sign.
lib/beacon-brief/player-grounding.ts 367 and 377 return "certain"; match.ts 277 then skips the doubt rule.
Failing examples, all linked in the live run: "AJB ruled out." with AJ Barner; "AJ is back at practice today." with AJ Barner; "Josh is out this week." with Josh Jacobs; "JJ will start Sunday." with J.J. McCarthy. "Allen is out" is held for the same doubt, so these should be too. This is the shape of the original error: a short form, and a guess.
Fix: have howNamed report "first" and "initials" as their own kinds, and run surnameDoubt for them. For initials use the cached initials index; for a first name add a ranked-by-first-name index to the same cached read. Accept the same second signs. In 60 days 1 link rested on initials (JSN) and 1 on a first name alone (Shedeur), so few correct posts should be held.

3. MEDIUM. A post that spells out a different man still links when that man is not ranked.
lib/beacon-brief/match.ts 279-287. Only ranked players and the name search's few candidates are compared.
Failing examples, all linked in the live run: "Zach Allen had two sacks vs. the Bills." with Josh Allen (the opponent even served as his second sign); "Jason Kelce says he misses football." with Travis Kelce; "Mike McCarthy was fired." with J.J. McCarthy.
Fix: when only the surname is present, read the players with that last name (one small query, needed for 3 of 1,085 links in 60 days) and pass them to postNamesNamesake. If the read fails, hold. That closes Zach Allen and any other man in the players table. Coaches and relatives are not in it; see the remaining risks.

4. MEDIUM. "WR Brown" counts as a second sign although six ranked receivers fit it.
lib/beacon-brief/match.ts 291.
Failing example, linked in the live run: "WR Brown is out." with A.J. Brown.
Judgment on the builder's first limit: the frequency is acceptable, but the fix is small enough to make. 47 surname and position pairs are shared by ranked players (Brown, Williams, Smith and Moore at WR; Johnson, Williams, Taylor and Robinson at RB). A search of all 1,727 posts of 60 days found no post with a position abbreviation directly before one of those surnames standing for a player's bare surname. So it would be rare.
Fix: accept the position only when the ranked read succeeded and no other ranked player with the surname has that position. After a failed read, ask for the team. The existing test that links "QB Mahomes" after a failed read then needs to expect review.
Judgment on the second limit: "Hollywood Brown is out." is held with Marquise Brown first. Right choice, and one click. It did not occur in the replay.

5. MEDIUM, older than this change. "Unhide" and "Publish anyway" never post the Discord card.
lib/relays/write.ts 733-847. Only updateRelayText (711-715) queues a first card. setRelayStatus queues nothing for a Relay that is not attached to another card.
Failing example: a correct post is held, the owner links the right player and presses Unhide. The Relay goes live and Discord gets nothing. In 60 days 10 Relays were published over the check and none has a card. Saving the edit form does post it.
Fix: in setRelayStatus, when a hidden Relay is published, has no discord_card_ingestion_id, and its post has neither discord_message_id nor discord_webhook_id, queue one discord_post, as updateRelayText does. Skip it when the post is older than a set age, so old news does not go out as new, and say in the announcement whether a card was queued. If the silence is intended, say so beside the two buttons.

6. MEDIUM, older than this change. The review row tells the owner to wait for something that never happens, and does not say what to do next.
components/admin/beacon-brief/moderation-manager.tsx 315-320 and 339; app/admin/beacon-brief/moderation/page.tsx 122.
Every row says "The article is still being written. You can resolve this once it exists", because articleReady means an article id. All 56 match rows of 60 days have a Relay and none has an article. The buttons do work. After a choice the screen says "Linked X." even when the Relay is still hidden and must be published on the Relays page.
Fix: load the Relay's status with the row. Show the waiting text only when there is neither a Relay nor an article. When the Relay is hidden, say so on the row with a link to the Relays review, and announce "Linked X. The Relay is still hidden. Publish it from the Relays page."

7. LOW, older. Failed reads in the matcher look like "no such player" or "no such team".
lib/beacon-brief/match.ts 374 and 337 drop the error from the name search and the nfl_teams read. The result is safe, since nobody is linked, but a correct Relay can be hidden and the row says the name could not be matched. Fix: check the error, retry once, then log it and give the row its own reason. The surname and initials read does this correctly.

8. LOW, older. The Discord "already sent" marker is not a claim.
lib/beacon-brief/worker.ts 1093-1096 sets discord_webhook_id without a condition. If two discord_post jobs for one post ran at the same moment in overlapping workers, both could send. One after the other is safe, because the guards at 1050 and 1062 stop the second. Fix: add .is("discord_webhook_id", null), select the id, and stop when no row comes back.

9. LOW. lib/player-search.ts 184 pages player_idp_seasons by player_id alone, and a defender can have two rows, so a page edge can skip one. This is finding 12 of the first review on the neighboring read. Fix: add season as a second order column.

10. LOW. Test and record gaps.
- No test covers a label name missing from the model's list, shared initials or a shared first name.
- moderation-manager.test.tsx checks rendered text only. Nothing tests the announcement or the focus move after a choice.
- match-resolution.ts 56 and 122 overwrite detail, so the reason is lost once a row is settled and nobody can later count why items were held. Fix: keep reason in the new detail.

FIRST REVIEW, FINDING BY FINDING
- 1 (labels and timeline): fixed for names in the model's list only. See finding 1 above.
- 2 (surname of somebody else): fixed for ranked men. See finding 3 above.
- 3 (address and tags): fixed, with the same gap for a name in neither the model's lists nor the headline.
- 4 (follow-up rows): fixed. The rows open after the follow-up's Relay is written.
- 5 (reason on the screen): fixed.
- 6, 9, 11, 12: fixed.
- 7, 8, 10: left on purpose, as that review allowed. Finding 2 above now asks for part of 8.

THE 60-DAY REPLAY
- 836 published Relays, 1,085 players linked by the matcher.
- Surname rule: 0 review rows and 0 Relays held. The builder's claim holds. Three links rested on a surname alone: Dallas Goedert, Drew Lock, Garett Bolles.
- Whole fix: 2 Relays pass with their stored links and fail with the matcher's links alone. One is caused by this fix, garrett-returns-field-rams. The other, saints-activate-wr-jordyn-tyon, is the misspelling "Jordyn Tyon", which matched nobody under the old rules either. So 1 of 836 is right.
- 7 more fail even with their stored links, all in fact values. The result is the same with the new label rule switched off, so this fix did not cause them. The builder listed 3, counting name misses only; the other 4 are fact misses.
- Review rows on those Relays: 51 names with no match, 9 teams not in the post, 3 shared full names.
- Limit: the replay uses stored AI answers, some corrected by hand. It covers published Relays only.

OTHER POSTS TRIED
- Linked correctly: CMC, DK, ARSB, CeeDee, Bijan, Mahomes, Kelce, Lamar Jackson with the Ravens, "Marvin Harrison" for the son (the father is not in our data).
- Held correctly: "the Sun God", a reporter's handle that contains JSN or Josh Allen, "Deion Sanders" for Shedeur, "Zac Taylor" for Jonathan Taylor, "Kyle Allen" for Josh Allen, Lambeau Field for the Packers, the Cowboys for Micah Parsons.
- Ordinary posts that open a row they should not need: "AJ Brown" never equals the stored "A.J. Brown" when the model writes it without periods; Justin Jefferson and Lamar Jackson when no team is given, because another player has the same name. These are older rules and the Relay still publishes, without the player link.
- A rookie missing from the players table matches nobody and goes to review. One in the table but not yet ranked links by full name, but does not count as sharing a surname.

PLUMBING THAT IS SOUND
- Choosing a candidate only adds a link. It publishes nothing and sends nothing to Discord, and pressing twice adds one link. Publishing is a separate step on the Relays page, and its edit form sends one card.
- The link buttons carry the player's name and are described by the row, the post and the reason. They are 44 px high. A success is announced and takes focus; an error is announced as an alert.
- A native edit does not re-match players, and a new wrong name fails the check, apart from finding 1. A follow-up post goes through the same matcher. An old link stays after an edit removes that player.
- The relevant-player read is cached for 30 minutes, paged or read in chunks of 200, and used only when needed. A failure is not cached and leads to asking for the second sign.
- The initials line is data. The prompts stay in the database.
- No guard.test.ts or naming.test.ts is changed. The matcher tests check behavior.

REMAINING RISKS FOR THE OWNER, IN PLAIN WORDS
- If a post is about two players and the AI swaps who did what, the site cannot tell, because both names really are in the post.
- If a post names a coach or a relative who shares a player's surname, such as Mike McCarthy, and the AI answers with the player, the wrong man could still be linked. None was found in 60 days.
- If a post gives only a surname plus a team, and the AI picks the wrong man of that surname from that team, he is linked.
- A city counts as its team. "He had surgery in Dallas" lets the AI name the Cowboys.
- A player traded today can carry his old team until our player data updates.
- Linking somebody by hand turns the name check off for that name, so a wrong click can still publish a wrong name.
