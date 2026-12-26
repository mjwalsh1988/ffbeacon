Open decisions for the site owner, 2026-12-26

OWNER ANSWER, 2026-12-26 (afternoon): "decisions are all approved with your recommendations".
All 32 items are settled on the orchestrator's picks as given to the owner in chat:
A1 keep one hour. A2 approve ranges. A3 deletion record kept forever. A4 keep (Send again
overrides). A5 repair the 11 draft snapshots after the release.
B6 to B16 all text approved; B11 terms date moves to the release day; B16 keep "Reported".
C17 delete guide questions after 12 months (code, next round). C18 owner deletes the two
messages in admin. C19 close the stuck correction row (one write, at this push). C20 repair
the league missing its bracket (one write, at this push). C21 yes, C22 yes, C23 yes (code,
next round). C24 no. C25 one Super Bowl edition Feb 16 (code, before Feb 9). C26 1,500 word
playoff Brief (code, before Jan 12). C27 yes, C28 strip, C29 solid, C30 add (code, next
round). C31 leave. C32 later.
Timing told to the owner and approved with the picks: 19 and 20 with this push; 26 and 25
soon after because they have dates; the other code items in the next round.
Also this day: St. Brown headline is already true ("ruled out of practice"); owner approved
an edit, but none is needed unless the second review says otherwise.

Answer each with the word in quotes. "Before release" means it goes live, or is run, with the next push.

Note: you approved "four decisions" recently that are not written down in the project files I can read. If any item below is one of those four, skip it.


GROUP A: needs an answer before the release

1. How often game-day odds refresh.
Today: league odds are worked out again at most every 12 hours. The new code does it every hour while games are on, so odds visibly change on game days and we ask Sleeper for scores more often.
Choices: "keep" one hour. "twelve" goes back to 12 hours.
Recommendation: keep (builder's pick; the reviewer also says keep). Built: one hour.
Changing needs: a small code change. No database change.
Ref: build-M-Z06-4-1.md, review-M-Z06-4-1.md.

2. Limits on your admin number settings.
Today: the live site saves almost any number, including blanks. The new code refuses numbers outside a set range. Every value you have now passes.
The main ranges: value adjustment floor factor 0.1 to 1 (now 0.5); ceiling factor 1 to 5 (now 1.5); pick value multiplier 0.1 to 3 (now 0.85); AI calls per run 0 to 1000 (now 60); trade assets per side 1 to 50 (now 12); search letters before suggestions 3 to 10 (now 4); Brief run hour 0 to 23 (now 9); a player value band must be at least 250 wide. The other settings have wide ranges of the same kind.
Choices: "approve" keeps them. "read" and I read you the full list first.
Recommendation: approve (builder's ranges, tightened by review). Built.
Changing a range needs: a small code change. No database change.
Ref: build-M-WF14-1.md, "Ranges for the owner to agree".

3. The record kept after an account is deleted.
Today: nothing records a deletion. The new code keeps the date, the old account number, which admin did it and whether it finished, with no name or email, and no end date. The privacy page says so.
Choices: "forever" keeps it as built. Or say a period, such as "two years", and it is deleted after that.
Recommendation: none recorded. Built: kept with no end date.
Changing needs: new code and a new privacy sentence. No new table.
Ref: build-M-PRIV-02-1.md.

4. Discord cards for old news.
Today: an old post can be sent to Discord late. The new code sends no card for news that has been public more than a day. It waits in Moderation. Retry does not send it. A "Send again" button sends it at any age because you pressed it.
Choices: "keep" as built. "never" means no card after a day, even with Send again.
Recommendation: keep (second reviewer's direction, built).
Changing needs: a small code change. No database change.
Ref: build-M-Z12-4-1.md.

5. Fix 11 saved draft results that have wrong grades.
Today: 11 finished drafts were locked when no games were left to project, so every team has a lineup score of 0 and wrong letter grades. The new code stops new ones. These 11 stay wrong unless repaired.
Choices: "repair" runs a one-time fix after the release that saves the old grades and rewrites only the grades. "leave" does nothing.
Recommendation: repair (builder and reviewer). Not run.
Needs: a one-time script and a database write. No table change.
Ref: build-M-Z09-3-1.md, "DATABASE STEP".


GROUP B: text to hear and approve before the release

Answer "approve" or "change" for each.

6. Privacy page: signing in.
"We never receive your Google or Discord password."
"You can also make an account with an email address and a password. Supabase, our sign-in provider, stores that password in protected form, and we do not keep a copy in our own tables. When you reset or change it, the new password, and your current one if we ask for it, passes through our server on its way to Supabase."
"Our sign-in provider, Supabase, keeps a browser name and an IP address for each active session. The address is often our own server's and not yours, so your account page does not show it."
"If you use a password here, make it a strong one you use nowhere else. If you sign in with Google or Discord, turn on their two-factor authentication."
Ref: app/privacy/page.tsx.

7. Privacy page: what other people can see.
"The leaderboards for our games, Signal Scout and Long Shot, show your name and photo to other people, next to your scores. The name is your display name. If you have not set one, it is your first name and the first letter of your last name. If you have given no name either, it is a label made of the word Scout and four letters or numbers. We do not use any part of your email address there."
"This data is already public on Sleeper. Anyone who has the link to a league here can open its overview, team rosters and transactions, signed in or not. The other pages of a league need an account, but that account does not have to belong to the league. The pictures made for sharing a league or a trade show the league's name and its managers' names to anyone who has the link, including managers who have never used FF Beacon."
Ref: app/privacy/page.tsx.

8. Privacy page: Google Analytics.
"You can turn Google Analytics on or off with the "Allow Google Analytics" checkbox at the bottom of every page. It starts off, and stays off until you turn it on, if you are in the European Economic Area, the United Kingdom or Switzerland, if we cannot tell which country you are in, or if your browser sends the Global Privacy Control signal. For everyone else it starts on. We work out the country from your connection when a page loads. While Google Analytics is off, its code is not loaded, nothing is sent to it, and any of its cookies already in your browser for this site are removed. Your choice is saved in a cookie in that browser, so it has to be made again in another browser or after you clear your cookies. If your browser does not keep the cookie, turning it off lasts until you close or reload the page."
"Basis: where Google Analytics starts off, your consent, given by turning it on and withdrawn by turning it off. Everywhere else, our legitimate interest in improving the product. We do not show a cookie consent banner. The checkbox is at the bottom of every page, and the Analytics block in section 1 says where it starts off."
"If your browser sends the Global Privacy Control signal, Google Analytics stays off unless you turn it on yourself. We do not yet act on that signal for advertising; use the opt-out links above, and this page will say so when that changes."
Ref: app/privacy/page.tsx.

9. Privacy page: keeping and deleting data.
"Account and preference data, including your photo, your ranking boards and your game history: while your account is active, and deleted when you ask us to delete the account."
"Messages you send through a contact form: deleted 12 months after we mark them handled, unless we did not record which form sent them. Those, and questions you send through the guide, are kept until we delete them. When an account is deleted we delete the ones sent while signed in to it, and the ones sent with its confirmed email address."
"Trades you saved in the Signal Check trade calculator: deleted with your account if you kept them private. A trade you shared by link stays at that link, and no longer carries your account id."
"When we delete an account we also delete the review we wrote, with any files in it, and the copy of the Game Plan and its choices that we saved with the order."
"Deletion records: when we delete an account we keep a record that it happened, with no end date. It holds the date and time, the old account id, which admin did it, and whether every step finished. It holds no name and no email address. Until the deletion has finished it also lists the ids of the account's orders, so that we can remove what goes with them."
"We also wait while a card dispute is open about one of your orders or about a donation made with your account's email address, or while one of your orders can still be paid by card. We cannot match a donation made with a different email address to your account."
Ref: app/privacy/page.tsx.

10. Privacy page: limits, donations and outside services.
"Where you are signed in, most limits are counted against your account identifier."
"Some limits use the hash of your IP address even when you are signed in: the live draft tool, On The Clock, our contact and question forms, and the error reports described below."
"Rate-limit hashes: many are deleted within about two days. Some, such as those saved with a game or a league sync, are kept longer. Limits counted against your account are deleted with it."
"If a donation is refunded or disputed, the record also holds the amount refunded, the status of the dispute and the dates."
Email service list now ends: "and confirmations and answers to questions you send us."
"Sleeper. Our servers read public league, player and statistics data from it, and send it a username you enter so it can be looked up. Player photos, team logos and Sleeper avatars load from Sleeper's image server straight into your browser, so Sleeper sees what any website sees: your IP address, your browser details and that the request came from our site."
The page date will be set to the release day.
Ref: app/privacy/page.tsx.

11. Terms page: deleting an account.
"That does not remove league data we have already synced. It is public on Sleeper, and anyone who has the link to the league here can see it."
"Deletion removes your account, your photo, your preferences, your voting history, your saved Game Plan choices, the messages you sent us through the guide and contact forms, any review we wrote for you and your membership, including any access that is left on it. Order and payment records stay, as the Privacy Policy explains."
"We also wait to delete an account while a card dispute is open about one of its orders or about a donation made with its email address, or while one of its orders can still be paid by card."
"Public Sleeper league data synced for a league stays on the Service after an account is deleted."
The terms date now reads December 25, 2026. Say "date" if you want it moved to the release day as well.
Ref: app/terms/page.tsx.

12. Who Should I Start, in the offseason.
Shows on the Who Should I Start page once the regular season is over.
Heading: "Who should I start? Verdicts return next season"
Top line: "The regular season is over. Start/sit verdicts return when projections for next season are published."
First paragraph: "The {season} regular season is over, so there is no weekly verdict to give. Two or more offensive players can still be compared here."
Search result description: "Who should I start? Beacon Breakdown is the free fantasy football start/sit tool. The regular season is over, and weekly verdicts return next season."
Note: {season} shows as the year.
Ref: build-M-Z10-2-1.md.

13. Signal Scout clues, during the season.
Shows as paid clues in the Signal Scout game. The figures are examples.
Label "PPR points range this season so far"
"150.0 PPR points (18.8 per game) so far in 2026"
"8 games played so far in 2026"
A total yards range followed by "so far in 2026"
"700 receiving yards so far in 2026" (other single stats end the same way)
"50 receptions, 700 yards, 6 touchdowns so far in 2026"
"Best season since 2020: 150.0 PPR points so far in 2026"
"Best season since 2020: 700 total yards so far in 2026"
Label "Positional rank so far", value "Currently WR12 in 2026"
"Best finish since 2020: WR12 so far in 2026"
Ref: build-M-Z13.md.

14. Email for a review added to a membership.
Sent after payment when a member added a review.
Subject: "Order FFB-100001: your Basic Review code"
Heading: "Your team review code."
"You added one Basic Review to your membership. It is a team review written by hand. This code takes the full price off."
Preview line: "Code PLUSXXXX, for the review you added to your membership."
Ref: build-BUG-PLUS-EXPIRY.md.

15. New sentences from the coupon fix that you have not been shown.
Admin, when you move the membership start date: "Review codes already sent keep their end date." If the start moves later: "The terms count a code from the new date when that is later, so give each unused code a later end under Orders, Coupons."
Admin coupon form: "Last day, Eastern, optional" and "The code works until 11:59 PM Eastern on this day."
Form errors: "Enter the last day as a real date, or leave it empty for no end." "Enter the start as a real date and time, or leave it empty to start now." "The end must come after the start."
Customer, on a card review order over a day old: "This order is more than 24 hours old, so it can no longer be paid. Start a new order from your Game Plan." (or "the trade calculator.") Link: "Start a new order". Timeline: "The payment page expired."
Ref: build-BUG-PLUS-EXPIRY.md.

16. Weekly Brief wording from the report badge fix.
You approved the badge labels. These go with them.
Injury list note: "Players the period's Relays report as out, out for the season, expected to miss time, doubtful, on injured reserve, on PUP or designated to return, by their newest report. The status is from the report on the date shown." (the rest is unchanged)
Waiver note: "excluding players on the injury timeline or with an unresolved injury report."
Tile: "Players ruled out, out for the season or placed on IR"
New columns: "Later report" (empty cells say "None") and "Reported". The builder added "Reported"; say "drop" to remove it and the date wording.
Ref: build-BUG-RELAY-BADGES.md.


GROUP C: can wait until after the release
Answer now if you want it built first. None is built unless it says so.

17. Delete old guide questions.
Today: questions sent through the guide, with name and email, are kept until you delete them. Published answers are separate.
Choices: "delete" removes the question record 12 months after it is published or denied; the answer stays. "keep" as now.
Recommendation: delete (reviewer). Needs: new code and a privacy sentence.
Ref: review-M-WF10-1.md.

18. Two old contact messages that will never delete themselves.
Today: two messages (About and author forms) have no recorded form, so the 12 month cleanup skips them.
Choices: "mine" you read and delete them in admin once answered. "you" I delete them after you confirm they are answered.
Recommendation: you read and delete them (builder). Needs: nothing.
Ref: build-M-WF10-1.md.

19. One stuck "needs correction" item in Moderation.
It is about a withdrawn report on a Rams tight end's ankle sprain, quoted in the published Week 12 Brief. There is no button to close it. Closing it only removes it from your list; the article does not change.
Choices: "close" closes it once. "correct" means you fix the article first, then it is closed.
Recommendation: you decide whether the article needs a correction, then close (reviewer). A permanent close button would be new code.
Needs: one database write.
Ref: review-M-WF12-1-second.md, row 406671d0.

20. One finished league with no playoff bracket stored.
Today: one past league that had playoffs shows no winners bracket, and it is never synced again on its own.
Choices: "repair" fetches it once from Sleeper. "leave" it.
Recommendation: repair (reviewer). Needs: a one-time database write.
Ref: league-sync-paths.md 4.6, review-M-Z04.md.

21. Recheck finished weeks for scoring changes.
Today: once a week is final we never fetch it again, so stat corrections are missed and a close game can show the wrong winner.
Choices: "yes" rechecks. "no" leaves it; the Refresh button still repairs a league.
Recommendation: yes (research report). Needs: new code.
Ref: league-sync-paths.md 4.1.

22. Fetch current scores on every real sync.
Today: Sync can say it worked while scores are hours old, because scores are fetched only when the odds are due.
Choices: "yes" or "no". Recommendation: yes (research report). Needs: new code; about 3 extra Sleeper requests per sync.
Ref: league-sync-paths.md 4.2.

23. Commissioner score corrections.
Today: when a commissioner overrides a score on Sleeper, we ignore it and use the original.
Choices: "yes" counts the override. "no" as now.
Recommendation: yes (research report). Needs: new code, and possibly a one-time database repair of stored results.
Ref: league-sync-paths.md 4.3.

24. Past seasons of a league.
Today: a normal sync does not collect earlier seasons.
Choices: "no" as now. "yes" queues them in the background.
Recommendation: no (research report). Yes needs new code.
Ref: league-sync-paths.md 4.5.

25. The Super Bowl edition of the Brief. Needed before February 9, 2027.
Today: the last weekly edition is for a week with no game, and none covers the Super Bowl. The record says your open decisions were settled, but no answer to this one is written and nothing was built.
Choices: "one" skips February 9 and publishes one Super Bowl edition February 16. "two" is a preview February 9 and a recap February 16. "leave" as is.
Recommendation: one (handoff pick). One and two need new code.
Ref: HANDOFF.md, "OWNER DECISIONS from #27", item 1.

26. Shorter Brief in the playoffs. Needed before January 12, 2027.
Today: a playoff edition must be at least 3,000 words and the writing instructions still ask for a projection report. Not built, and no answer is written.
Choices: "yes" sets 1,500 words and drops that demand in the playoffs. "no" as now.
Recommendation: yes (handoff pick). Needs: new code and a database change to the stored instructions.
Ref: HANDOFF.md, "OWNER DECISIONS from #27", item 2.

27. Trades accepted long after they were offered.
Today: a trade accepted two or more weeks after the offer is missed until someone presses Refresh.
Choices: "yes" looks back three weeks on each sync. "no" as now.
Recommendation: yes (handoff pick). Needs: new code; two more Sleeper requests per sync.
Ref: review-0011-0012-0037.md, 37-B.

28. Sleeper "mascot message" lines.
Today: short lines managers write at opponents are stored and publicly readable, though the site never shows them.
Choices: "strip" stops storing them and clears old ones. "keep".
Recommendation: strip (handoff pick). Needs: new code and a one-time database cleanup.
Ref: review-0011-0012-0037.md, 11-C.

29. Faint highlight in search lists.
Today: in several search boxes, including Who Should I Start, the highlighted suggestion is very hard to see.
Choices: "solid" gives a strong highlight. "leave".
Recommendation: solid (handoff pick). Needs: new code.
Ref: review-0028.md finding 5.

30. Link preview pictures that the bot check may still block.
Today: the planned firewall change lets through only the pictures that have a request limit. Seventeen kinds have none, so shared links to the home page, guides, articles, news reports, players and rankings may show no picture on some apps.
Choices: "add" builds limits, then lets them through. "later".
Recommendation: add them as a follow-up (builder). Needs: new code and a firewall change.
Ref: build-M-SEO-04-1.md.

31. Privacy signal and advertising.
Today: a browser that sends the Global Privacy Control signal turns analytics off but does not change advertising. The privacy page says so.
Choices: "leave" or "honor" it for advertising too.
Recommendation: none recorded. Honor needs new code and new privacy text.
Ref: build-M-PRIV-02-1.md, "Noticed, not fixed".

32. Three approved text rewrites not written yet.
The trade guide's worked example, three shorter search descriptions, and shorter page titles. You asked to see them first. They are in the lower priority work, which is not being built before the release.
Choices: "later" or "now".
Recommendation: later (your stop rule). Needs: new code.
Ref: audit numbers 663, 1144, 1145.


ALREADY ANSWERED

"Record" means the line in the handoff: "No owner decision is open now except the older items never laid out with picks".

- Guide form limit key (network or account): settled by review, "I do not think it needs the owner"; built on the network.
- Extra projection runs on Wednesday, Friday and Saturday: closed by the record; schedule unchanged, one run a day. The record does not name it.
- Sleeper sync kickoff freeze: kept and committed; closed by the record, which does not name it.
- Board limit start date: shares February 1, 2027; closed by the record, which does not name it.
- Best ball dynasty startup picks: "APPROVED, fix now"; built.
- Avoid list minimum: "I meant 24 leagues, not 24 months".
- Manager Pulse old report kept 3 days: "APPROVED".
- Missed review codes: "no 30-day limit, expiry from the day the code is made".
- Playoff bidding rule: "approved, build now"; built.
- Eliminated rivals in playoff prices: "Approved as a LATER change" (redraft only).
- Trade builder: "keep the live (new) trade builder, remove the hidden (old) one".
- Trade Ideas during a Sleeper outage: "keep the retry page as built".
- Trade share picture limit: "60 a minute per caller, as built".
- Relay addresses and the Aiyuk tag: "change the web addresses ... fix the Aiyuk tag".
- My Rankings help entry: "write and add now".
- Committing the audit folder: "COMMIT THE audit/ FOLDER".
- Nightly source shift emails: "keep ... for two weeks then revisit".
- Outside uptime service: "keep only the internal health watch".
- Restoring archived Briefs: "no restore".
- Privacy date: "set to the real release day at the push".
- Silent value change size: "leave the silent change size readable".
- Partly refunded order with no pending work: "stays OFF Needs attention".
- Ranking board limit: "Free account: 2 boards. Beacon Plus: 25 boards maximum."
- Coupon and code expiry: end of the expiry day, 11:59 PM Eastern; terms rule confirmed; new sales and checkout sentences approved.
- Report badge labels: you approved them.
- St. Brown headline: you approved changing it.
- Firewall changes: you said to make them through Claude in Chrome.
