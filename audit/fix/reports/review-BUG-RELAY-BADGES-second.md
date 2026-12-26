# Second review: BUG-RELAY-BADGES

Reviewed 2026-12-26 on top of 41f695af. Reads only: selects and the script's dry run. `--apply` was never run, no source file was changed.

## Verdict

FIX, THEN SHIP. No kept badge I read is false, and the write path, script and admin panel are safe. The check is too strict in a few exact places: it rejects wording the new prompt tells the model to accept ("are placing on injured reserve", "are trading", "are releasing"). The diff at the end restores those forms. Apply it before running the script with `--apply`.

Findings: 0 high, 3 medium, 5 low.

## Findings

### 1. MEDIUM. Clearly official forms fail, today and for new posts
lib/relays/availability-evidence.ts:149 to 243.

The prompt in 0431 counts a move "made or being made today" or "agreed". The check takes only the past tense, so a right answer from the model is removed. Commonest forms that fail, all from stored posts:

- IR: "Jets are placing DT T'Vondre Sweat on Injured Reserve", "Vikings officially placed LB Jamal Adams on season-ending injured reserve", "Eagles placed RB Will Shipley on the injured reserve list", "Cowboys placed S Jalen Thompson and DT Jonathan Bullard on injured reserve" (the first player of two is lost, the second passes), and any ending such as "sidelining him a minimum of four games".
- Roster: "are signing", "are releasing", "are waiving", "are trading", "Trade: Colts are sending WR Keenan Allen to the 49ers", "signed former Falcons WR ...", "was suspended one game".
- Questionable: "Steelers WR Michael Pittman, listed as questionable for Sunday due to a foot injury, is expected to play."
- Out: two players in one list ("downgrade A.J. Brown and TreVeyon Henderson to out", "both are out Sunday"), "Jonathan Greenard ruled out for Sunday's opener".
- Expected to miss time: "suffered a high ankle sprain and is expected to miss 4-6 weeks" (a range is not read).

The forms named in the task do pass: "X (hamstring) is out for Week 9", "placed X on injured reserve", "X is inactive tonight".

Fix: the diff below.

### 2. MEDIUM. `sent X to` can never pass, so almost no trade keeps its badge
lib/relays/availability-evidence.ts:227. The form ends at "to", and TAIL then needs the sentence to end or one of a few words to follow. A team name always follows. 1 of 73 published "Traded" badges is kept. Fix: the form must take the team name in (in the diff). It also stops "sending QB Shedeur Sanders to a specialist".

### 3. MEDIUM. Some false sentences still pass
All 82 of the first review's sentences give no badge (tests read and run). Of my 40 new ones, 18 pass. Most are far-fetched. These can really appear in a reporter's feed:

- ir: "Dolphins placed WR Tyreek Hill on injured reserve in 2025."
- out: "Jets ruled out RB Breece Hall in Week 3. He plays tonight."
- traded: "Jaguars acquired WR Brian Thomas in the 2024 draft."
- out: "Bills WR Keon Coleman is out Monday with his family for the birth of his child." (a bare weekday can be a practice day)
- out: "Drake Maye has been ruled out for the remainder of the game." Stored and kept, as is Kyle Hamilton's. The team did rule them out of that game, so the badge is not false, but the same post about Deebo Samuel is stripped.

The other passing ones: "out against the wishes of doctors", "out for Sunday brunch", "ruled out for the Pro Bowl skills contest", "listed as out, then corrected the report", "ruled out Sam Darnold, the team's radio host joked", "active today in the community", "active today on the trade block", "questionable for Pro Bowl voting", "doubtful for training camp", "signed to a jersey deal", "traded to the bench", "released from the medical tent", "cut off mid-answer", "will miss time with his family".

One cause is a real hole: line 299 removes words after a comma as if they were another player's name (", then corrected the"), before the doubt words are looked for. Fix: the diff closes all 18.

### 4. LOW. The St. Brown headline change is not needed
scripts/fix-relay-status-badges.ts:54. The stored headline is "Lions WR Amon-Ra St. Brown ruled out of practice due to rib injury." The post says he was a non-participant in practice. The headline is about practice, not the game, and it is true in substance; only the verb is the model's. By the instruction in this task, drop HEADLINE_FIX, readHeadlineRow and the headline write. The proposed sentence is also true, so keeping it does no harm: the owner approved an edit, and the header comment "no one ruled him out" is the part that overstates.

### 5. LOW. A stated lost season loses its badge instead of changing it
"Vikings LB Andrew Van Ginkel is out for the season" goes from "Out" to nothing, though "Out for the season" would pass. This follows the rule that old posts only lose badges. Nothing to fix unless the owner wants it.

### 6. LOW. Removing a later badge can bring an older one back
In the week 15 period St. Brown returns to the timeline as "out", because his newer badge is removed; the row does carry the later headline ("may play Monday Night Football"). Only a redraft of that week would show it. No such row appears in week 16.

### 7. LOW. A player the Relay does not link gets no badge
44 stored posts with a badge have no primary player, for example "Vikings ruled out TE TJ Hockenson due to a concussion." Accepted by design.

### 8. LOW. The script's comment about the backup
The system temp folder can be cleared. Copy the file somewhere lasting on the day it is run. The build report says so; the script's printed line does not.

## 1. Kept badges

I read 46 published badges the script keeps (12 out, 6 active, 5 questionable, 3 doubtful, 5 injured reserve, 2 PUP, 13 roster) against their posts. None is false.

## 2. Badges that would be removed

81 published rows, spread over values and months:

- True and officially supported, lost wrongly: 28
- True or partly true, not an official status for that value: 20
- False: 33

By value (lost wrongly / not official / false): out 3/10/5, active 0/0/16, questionable 4/1/6, signed 7/1/1, injured reserve 3/5/0, traded 6/0/0, released 2/1/1, suspended 1/0/2, waived 1/1/0, PUP 1/0/1, doubtful 0/1/1.

Weighted by how many of each value are removed, about 30 percent of the 1,266 are true badges, near 380. I also read every removed injured reserve, PUP, traded, released, waived and suspended row, and every removed out or questionable row with a ruling word. That reading gives about 370: roughly 33 out, 47 questionable, 70 injured reserve and PUP, 55 traded, 32 released, 107 signed (estimated from the sample), 20 suspended, 9 waived, none of the "Active" ones. So about two thirds are roster news. For "Out", the check is close to right: 135 kept, about 33 lost.

With the diff, about 145 of these come back and 3 are newly dropped (Braxton Jones "in Week 3", Maye and Hamilton "remainder of the game"). I read all the restored rows and none is false. Published badges kept: 321 now, 463 with the diff.

## The weekly Brief

Simulated with the real dataset functions on the stored Relays. The "stored badges" columns match what the published week 14 and 15 editions hold (18 and 26 rows, tiles 18 and 27).

- Week 14: timeline 18 rows, then 5 after the script, 8 with the diff. Tile 18, 5, 8. Players kept out of the waiver targets 23, 27, 27.
- Week 15: timeline 26, 16, 19. Tile 27, 14, 17. Waiver 32, 37, 38.
- Week 16 so far: timeline 20, 14, 15. Tile 19, 13, 14. Waiver 21, 21, 21.

The waiver list does not get weaker, because an injury post with no badge still keeps the player out. The timeline does get shorter. Of the 13 rows gone in week 14, 5 are official (Montgomery, Price and Chris Johnson on injured reserve, Van Ginkel out for the season, Rousseau out), 4 are long absences reported without a ruling, and 4 were never a ruling (Swift, Adams, Lawrence, Kraft).

Stored editions do not change. Their timeline, tile and waiver rows are saved with the article (articles.metadata.datasets). A Relay card quoted in an edition is drawn live, so its badge changes. The script affects only editions drafted after it, which means week 16 on Tuesday. After the script, two week 16 players who are really out would be missing even with the diff: Vita Vea (injured reserve; "Bucs placed nose tackle Vita Vea and offensive tackle Tristan Wirfs on season-ending injured reserve") and Alex Singleton ("will be out Friday"). Set both by hand in the Relays manager after the script: "Injured reserve" and "Expected to miss time". Adding "nose tackles?" to POSITIONS as well (tried, not in the diff below) keeps the first one, so only Singleton would need the hand edit.

## 3. Going forward

22 realistic posts in the style of the stored ones, with the value the new prompt asks for: 15 keep the badge now, 21 with the diff. The ordinary game rulings, practice reports, activations and "out for the season" posts pass. The seven that fail now: "are placing on injured reserve", "season-ending injured reserve", "are releasing", "Trade: are sending", "listed as questionable ... is expected to play", "expected to miss 4-6 weeks", and "downgraded to out ... and he will not travel" (still lost with the diff; accepted). I supplied the right value myself. How often the model picks it is not tested.

## 4. The two reported rows

- lions-amon-ra-st-brown-rib-injury-practice: "out" becomes "Did not practice", true. For the headline see finding 4.
- cardinals-activate-jeremiyah-love-53-man-roster: "active" becomes "Activated to roster", true. Neither carries a week.

## 5. Other first-review findings

- The badge panel closes after a saved badge. Applied.
- The backup goes to the system temp folder, so the tree stays clean. Applied.
- season_ending is "yes" for out_season with no return week. Applied.
- The write.ts and script comments are corrected. Applied.
- Script: a second run changes nothing if no badge was set in between; it pages by 1,000 ordered by id, checks the count, prints rows and counts before writing, matches the old value on each update, and writes availability (plus the one headline). relays has no triggers. It does not touch status, updated_at, source_posted_at, the Discord columns or the address, so nothing is sent, published again or reordered.
- Dry run repeated: 1,606 badges (one new since the build), 1,283 to change, 1,266 published.

## Checks run

- npm run typecheck: clean. eslint on the changed files: clean.
- vitest on lib/relays, lib/brief-desk, components/relays, components/admin/brief-desk: 29 files, 565 passed.
- The diff, tried on a copy outside the repo: all 240 cases of availability-evidence.test.ts pass (the 82 traps and the 47 included), all 40 of my traps give no badge, and 22 more written against its own new forms give none.
- Speed: about 7 ms a call, no slow input found (16 names in a row, 148 ms).

## Not checked

- A browser, a screen reader, npm run build, the full suite, the migrations, `--apply`.
- The diff has not been through typecheck, eslint or the project's own test runner. It ran through tsx with a small stand-in for the test functions.

## The exact changes

Against lib/relays/availability-evidence.ts. Add the sentences in finding 3 as traps and the forms in finding 1 as true sentences.

```diff
@@ -108 +108 @@ const POSITIONS =
-const LEAD_WORD = `(?:(?:${TEAMS})'?|${CITIES}|${POSITIONS}|the|nfl|league|rookie|star|veteran|starting|backup|also|and|breaking|update|injury update|news|official|officially|sources?|per sources?|hc [a-z'-]+ [a-z'-]+|(?:head )?coach [a-z'-]+ [a-z'-]+)`;
+const LEAD_WORD = `(?:(?:${TEAMS})'?|${CITIES}|${POSITIONS}|the|nfl|league|rookie|star|veteran|starting|backup|also|and|breaking|update|injury update|news|official|officially|sources?|per sources?|espn sources?|trade|hc [a-z'-]+ [a-z'-]+|(?:head )?coach [a-z'-]+ [a-z'-]+)`;
@@ -116 +116 @@ const NOT_A_NAME =
-  "(?:a|an|the|to|for|of|with|on|in|at|as|is|are|was|were|be|will|not|no|any|his|her|their|surgery|fracture|tear|trade|trading|listing|listed|list|return|returns|activated|signed|placed|ruled|out)(?![a-z'-])";
+  "(?:a|an|the|to|for|of|with|on|in|at|as|is|are|was|were|be|will|not|no|any|his|her|their|surgery|fracture|tear|trade|trading|listing|listed|list|return|returns|activated|signed|placed|ruled|out|then|possibly|previously|potentially|likely|sources)(?![a-z'-])";
@@ -125,2 +125,2 @@ const GAME_WHEN =
-  "(?= for (?:sunday|monday|thursday|saturday|tonight|today's|week \\d+|this week)| vs\\b| against\\b| sunday| monday| thursday| saturday| tonight|$)";
-const SPAN = "(?:\\d+|one|two|three|four|five|six|eight|a few|a couple of|few|couple of|multiple|several)";
+  `(?= for (?:sunday|monday|thursday|saturday|tonight|today's|week \\d+|this week)(?! [a-z]+ with)| vs\\b| against (?:the )?(?:${CITIES}|${TEAMS})| sunday| (?:monday|thursday|friday|saturday)(?= night| vs| against)| tonight|$)`;
+const SPAN = "(?:\\d+(?:(?:-| to )\\d+)?|one|two|three|four|five|six|eight|a few|a couple of|few|couple of|multiple|several)";
@@ -139,0 +140 @@ function designation(word: "doubtful" | "questionable"): string[] {
+    ...(word === "questionable" ? ["{S}(?<core>, (?:who (?:is|are) |both )?listed as questionable(?: for [^,]{1,60}?)?(?: due to [^,]{1,40}?)?, (?:both )?(?:is|are) (?:expected|unlikely|not expected) to play)"] : []),
@@ -157 +158 @@ const FORMS: Record<Status, string[]> = {
-    `{S}(?<core>(?: officially)?(?: is)?(?: officially)? out)${GAME_WHEN}`,
+    `{S}(?<core>(?: officially)?(?: is| are| both are)?(?: officially)? out)${GAME_WHEN}`,
@@ -158,0 +160 @@ const FORMS: Record<Status, string[]> = {
+    "{S}(?<core>(?: (?:has|have) been)? ruled out (?:for|of) (?:tonight|today|sunday|monday|thursday|saturday)(?: night)?'s (?:game|opener))",
@@ -205,2 +207,2 @@ const FORMS: Record<Status, string[]> = {
-    "{V}(?<core>placed) {O}(?<core2> on (?:the )?(?:injured reserve|ir))(?![a-z])",
-    "{S}(?<core> (?:(?:has|have) been|was|were) placed on (?:the )?(?:injured reserve|ir))(?![a-z])",
+    "{V}(?<core>placed|(?<=(?:are|is) )placing) {O}(?<core2> on (?:the )?(?:season-ending |short-term )?(?:injured reserve|ir)(?: list)?)(?![a-z])",
+    "{S}(?<core> (?:(?:has|have) been|was|were|is being|are being|officially was) placed on (?:the )?(?:season-ending |short-term )?(?:injured reserve|ir)(?: list)?)(?![a-z])",
@@ -210,2 +212,2 @@ const FORMS: Record<Status, string[]> = {
-    "{V}(?<core>placed) {O}(?<core2> on (?:the )?(?:active/|reserve/)?(?:pup|physically unable to perform)(?: list)?)",
-    "{S}(?<core> (?:(?:has|have) been|was|were) placed on (?:the )?(?:active/|reserve/)?(?:pup|physically unable to perform)(?: list)?)",
+    "{V}(?<core>placed) {O}(?<core2> on (?:the )?(?:active/|reserve/)?(?:pup|physically unable to perform)(?: \\(pup\\))?(?: list)?)",
+    "{S}(?<core> (?:(?:has|have) been|was|were) placed on (?:the )?(?:active/|reserve/)?(?:pup|physically unable to perform)(?: \\(pup\\))?(?: list)?)",
@@ -214 +216 @@ const FORMS: Record<Status, string[]> = {
-    "{V}(?<core>signed|re-signed|claimed) {O}",
+    "{V}(?<core>signed|re-signed|claimed|(?<=(?:are|is) )(?:signing|re-signing)) {O}",
@@ -221 +223 @@ const FORMS: Record<Status, string[]> = {
-    "{V}(?<core>released|cut|parted ways with|terminated the contract of) {O}",
+    "{V}(?<core>released|(?<=(?:are|is) )releasing|cut|parted ways with|terminated the contract of) {O}",
@@ -224 +226 @@ const FORMS: Record<Status, string[]> = {
-  waived: ["{V}(?<core>waived) {O}", "{S}(?<core> (?:(?:has|have) been|was|were) waived)"],
+  waived: ["{V}(?<core>waived|(?<=(?:are|is) )waiving) {O}", "{S}(?<core> (?:(?:has|have) been|was|were) waived)"],
@@ -226,2 +228,2 @@ const FORMS: Record<Status, string[]> = {
-    "{V}(?<core>traded for|traded|acquired) {O}",
-    "{V}(?<core>sent) {O}(?<core2> to)(?![a-z])",
+    "{V}(?<core>traded for|traded|acquired|(?<=(?:are|is) )(?:trading for|trading|acquiring)) {O}",
+    `{V}(?<core>sent|(?<=(?:are|is) )sending) {O}(?<core2> to (?:the )?(?:(?:${CITIES}) )?(?:${TEAMS})(?![a-z]))`,
@@ -230 +232 @@ const FORMS: Record<Status, string[]> = {
-  suspended: ["{V}(?<core>suspended) {O}", "{S}(?<core> (?:(?:has|have) been|was|were) suspended)"],
+  suspended: ["{V}(?<core>suspended|(?<=(?:are|is) )suspending) {O}", "{S}(?<core> (?:(?:has|have) been|was|were|is being) suspended)"],
@@ -239 +241 @@ const FORMS: Record<Status, string[]> = {
-    `{S}(?<core>(?: is)? (?:expected to|will|going to) miss (?:(?:this week's|sunday's|monday's|thursday's|saturday's) game|the next ${SPAN} (?:weeks|games)|(?:at least )?${SPAN} (?:more )?(?:weeks|games|months)|(?:some )?time(?![a-z])|week \\d+))`,
+    `{S}(?<core>(?: (?:has )?suffered an? [a-z '-]{3,40}? and)?(?: is)? (?:expected to|will|going to) miss (?:(?:this week's|sunday's|monday's|thursday's|saturday's) game|the next ${SPAN} (?:weeks|games)|(?:at least )?${SPAN} (?:more )?(?:weeks|games|months)|(?:some )?time(?![a-z])|week \\d+))`,
@@ -247 +249 @@ const NEVER_BESIDE =
-  /n't\b|\b(?:not|never|no|nobody|none|without|neither|nor|yet|might|may|could|can|should|would|will|likely|unlikely|expect\w*|hop(?:e|es|ed|ing|eful)|plan(?:s|ned|ning)?|fear\w*|believ\w+|possib\w+|chance|doubts?|declin\w+|refus\w+|avoid\w*|almost|potential\w*|candidate|consider\w*|until|trending|seem\w*|appear(?:s|ed)?|on track|trying|wants?|aim\w*|target\w*|optimis\w+|confident|worr\w+|rumor\w*|if|unless|whether|barring|going to|set to|to be|deny|denie\w+|false|was|were|had|last (?:week|season|year|game|month)|previously|earlier|returned|returns|(?:is|be|now) back|but|while|whereas|instead|however|though|although|replac\w+|in place of|in talks|verge|shopping)\b/;
+  /n't\b|\b(?:not|never|no|nobody|none|without|neither|nor|yet|might|may|could|can|should|would|will|likely|unlikely|expect\w*|hop(?:e|es|ed|ing|eful)|plan(?:s|ned|ning)?|fear\w*|believ\w+|possib\w+|chance|doubts?|declin\w+|refus\w+|avoid\w*|almost|potential\w*|candidate|consider\w*|until|trending|seem\w*|appear(?:s|ed)?|on track|trying|wants?|aim\w*|target\w*|optimis\w+|confident|worr\w+|rumor\w*|if|unless|whether|barring|going to|set to|to be|deny|denie\w+|false|was|were|had|last (?:week|season|year|game|month)|previously|earlier|returned|returns|(?:is|be|now) back|but|while|whereas|instead|however|though|although|replac\w+|in place of|in talks|verge|shopping|in (?:the )?20\d\d|in week \d+|draft(?! pick)|offseason|medical tent|locker room|family|corrected|joked|jersey|endorsement)\b/;
@@ -274,0 +277,13 @@ const PRACTICE_REPORT: Record<"practice_dnp" | "practice_limited" | "practice_fu
+const CONSEQUENCE_VALUES: ReadonlySet<Status> = new Set<Status>(["ir", "pup", "out"]);
+const CONSEQUENCE = /(?:,? (?:sidelining|ruling) him|, meaning (?:he|the)|(?:,| that|, which| and| and he)? (?:now )?will (?:sideline him|miss (?:a minimum of|at least)|start qb)|,? and he now will miss).*$/;
+
+const FOR_GAME = /^ for (?!(?:the )?(?:tonight|today|sunday|monday|thursday|friday|saturday|wednesday night|week|this|their game|game|(?:season[- ])?opener|matchup))/;
+const STRAYS: Partial<Record<Status, RegExp>> = {
+  out: FOR_GAME,
+  doubtful: FOR_GAME,
+  questionable: FOR_GAME,
+  active: /^(?: today| tonight| sunday| monday| thursday| saturday)? (?:in|on|at) /,
+  traded: new RegExp(`^ to (?!(?:the )?(?:(?:${CITIES}) )?(?:${TEAMS}))`),
+  released: /^ (?:from|off) (?!(?:the |their )?(?:practice squad|injured reserve|ir))/,
+};
+
@@ -279 +294 @@ function formRegex(form: string, name: string): RegExp {
-    .replace("{O}", () => `(?<object>${LIST_BEFORE}(?:(?:(?:${TEAMS})'?|${POSITIONS}|rookie|star|veteran) )*${name}(?![a-z-])${paren})`)
+    .replace("{O}", () => `(?<object>${LIST_BEFORE}(?:(?:(?:${TEAMS})'?|${POSITIONS}|rookie|star|veteran|former|starting|standout|(?:first|second|third|fourth|fifth|sixth|seventh)-round (?:draft )?pick,?|(?:[a-z]+-time )?(?:all[- ])?pro(?:[- ]bowl)?) )*${name}(?![a-z-])${paren})`)
@@ -281 +296 @@ function formRegex(form: string, name: string): RegExp {
-  return new RegExp(LEAD + source, "d");
+  return new RegExp(LEAD + source.replace(/\(\?<core2>/, () => `(?:${SEPARATOR} ${OTHER})*?(?<core2>`), "d");
@@ -291 +306,2 @@ function sentenceStates(value: Status, sentence: string, name: string): boolean
-    if (!TAIL.test(after) && !(value === "signed" && SIGNED_TAIL.test(after))) return false;
+    if (STRAYS[value]?.test(after)) return false;
+    if (!TAIL.test(after) && !(value === "signed" && SIGNED_TAIL.test(after)) && !(value === "suspended" && /^ (?:the (?:next|first) |a )?(?:\d+|one|two|three|four|five|six|eight)(?: regular-season)? games?\b/.test(after))) return false;
@@ -293 +309,2 @@ function sentenceStates(value: Status, sentence: string, name: string): boolean
-    let rest = sentence;
+    let rest = CONSEQUENCE_VALUES.has(value) ? match[0] + sentence.slice(match[0].length).replace(CONSEQUENCE, "") : sentence;
+    if (rest.length < sentence.length && !rest.startsWith(match[0])) return false;
```
