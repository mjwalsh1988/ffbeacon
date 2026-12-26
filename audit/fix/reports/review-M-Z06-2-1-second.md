Second review of batch M-Z06-2-1 (issues 108, 48, 107)

VERDICT: 107 and 108 are sound. The new cut count is much better than the old one, and FAAB rules are unchanged. Fix findings 1 and 2 before the commit: both make the Lineups page state something false in real leagues. High 0, medium 2, low 2.

FINDINGS

1. MEDIUM (48). lib/chopped/league.ts:114 chopsPerWeek. The count stays at 2 for a league that has just dropped to 1, and this is wrong in a live league today.
   League 1396904196782948352 (32 teams, synced 2026-12-26) cut two a week in weeks 1 to 14 and one in week 15. Week 15 scores: roster 11 had 186.18 and is out; roster 22 had 187.72, still has 27 players and is scoring in week 16. So the week 15 count of one looks deliberate, not half entered. Three teams are left with weeks 16 and 17 to play, which fits one a week.
   The rule sees 2, 2, 1 and answers 2. For week 16 the Lineups page will say "The 2 lowest scores in the league go out", compare against the wrong score and show a survival chance that is far too low. Before this batch that page said one, which was right, so this is a regression there. Power Pulse was already wrong and stays wrong: its stored chop chances for the three teams are 81, 48 and 71 percent, a total of 200 where one cut gives 100.
   Any 32 team league that cuts two a week and slows at the end will hit this. Eleven other 32 team leagues have the same steady two-a-week history; most of our copies of them are weeks old.
   Fix: return the smaller of the current answer and the latest chop week's count. A higher latest week is usually a catch-up and is still ignored; a lower one is believed. I replayed this over the histories below: it is right 251 times against 248, and today it changes only this one league. By reading, the existing cases in league.test.ts still hold. Add the 2, 2, 1 case. The cost: a two-cut league whose second chop is entered late reads as one until it is entered.

2. MEDIUM (48). lib/chopped/cut-line.ts:69-72 with components/league-lineups/cut-line-panel.tsx:50-54 and 82. On a settled week the page says the N lowest scores went out, with N from the number recorded. That is false when the commissioner caught up on missed weeks or uses another rule.
   Failure case: league 1400122299306283008, week 15, three recorded. Scores: roster 7 173.70 (out), 4 173.84 (still in), 2 177.06 (still in), 3 207.98 (still in), 1 214.14 (out), 6 217.44 (out). Roster 2 survived, but its page shows a score to beat of 207.98 and a margin of about minus 31. Before this batch it showed 173.70 and plus 3.36.
   Of 186 settled weeks with more than one cut in our 2026 data, 18 weeks in 7 leagues do not match the N lowest scores. Twelve are one league, 1374574719583416320: every week the lowest score goes out plus one other team whose rank by score ranges from 4th to 27th. There the open-week sentence is false too, and stored data cannot say what the second rule is.
   Fix: on a settled week use N only when the recorded teams really are the N lowest scores. Otherwise compare against the single lowest score, and have the panel say "{N} teams went out this week."

3. LOW (48). lib/power-pulse/engine.ts:1245 and 1251 still say "chance of being the lowest score in the league" for what is the chance of being chopped. The builder left these to the engine batch, and they are not done in the tree. The lines are stored with the Power Pulse rows. The engine batch already moves the model to pp-15, so reword them before that ships; reworded later, they need another version bump.

4. LOW, not fixable from data. A league that alternates by design is guessed wrong in its bigger weeks. 1389704319166595072 (20 teams) cut two in weeks 5 and 10 and one in the other twelve weeks to 14. The rule gives 1, right in the normal weeks and wrong in week 10, where the old rule happened to be right. The page states the count as a fact. Optional: in a league whose recorded weeks differ, say "Usually".

CUT COUNT: WHAT I CONFIRMED

- Counts match the builder: 634 leagues with a chop, 46 with a week above one, 23 change (17 from 2 to 1, 4 from 3 to 1, 2 from 4 to 2), and 23 stay at 2.
- Replay: for each of the 46 leagues I predicted every chop week after the first from the weeks before it, 287 predictions. Old rule right 162 times, new rule 248. The new rule is right where the old was wrong 91 times, and wrong where the old was right 5 times: 1384988942746550272 week 6, 1389704319166595072 week 10, 1393430418191056896 week 4, 1393986212498272256 week 8, 1399223309203173376 week 11. The first four are a league starting or repeating a two-cut week; the last is a catch-up week of four.
- Checked by hand against stored weekly scores, all correct at 1:
  - 1370163288544940032 (2 to 1): in weeks 10 to 14 only the lowest score went out each week, and the second lowest played on.
  - 1366074916494901248 (2 to 1): the same in weeks 10 and 11.
  - 1420910784501837824 (3 to 1): the same in weeks 10 to 14.
- Missed or late weeks: 1360083010849873920 has none in weeks 8 and 9 and three in week 10, and gets 1. 1399223309203173376 has none in weeks 5 and 10 and four in weeks 6 and 11, and gets 2. Both are right. A missing week is skipped and never counted as 0.
- Failed read: loadEliminatedWeeks (lib/power-pulse/load.ts:382) throws. Every stored league with a multi-cut week has all its roster rows.
- Final weeks: the Lineups count is capped to leave one survivor, and so is the simulation.
- Sleeper's settings do not carry the number. I listed every settings key and league metadata key on the 634 leagues, and none holds a cuts-per-week count. last_chopped_leg is a week and is missing on most multi-cut leagues. disable_elimination is 0 on some multi-cut leagues and 1 on others. History is the only source.

CALLERS

- loadLeague (lib/power-pulse/load.ts:352) is the only caller of chopsPerWeek.
- Lineups: score to beat, margin and survival chance move. Computed on each view.
- Power Pulse: chop chance, last-standing chance, expected weeks alive and final week move. The count is in leagueResultFingerprint, which the staleness check and the writer both use, so chopped rows rescore on the next view and other leagues keep theirs. The trade impact and Positional WAR what-if readers use the same version function, so they agree. The engine batch's pp-15 would rescore every league in any case.
- Game Plan: its fingerprint includes the Power Pulse time, so it rebuilds after a rescore.
- FAAB: chop chance before and after, final week, weeks projected, worth, rival danger boost and the default goal move. No bid result cache found in lib/faab.
- FAAB rules: this batch changes no FAAB file; the changes in lib/faab belong to other batches. The playoff rules from e22db31b are skipped for chopped leagues. Only the count fed in is different.
- scripts/verify-idp-invariant.ts reads the same field.

107 AFTER ITS FIXES

- gradesDraftCapital is dynasty only, and the page, skeleton, locked page, grades and share picture all use it. Model version is 9, checked in isFresh, the frozen-season path and the call-to-action figure. The personal plan is keyed on the shared plan's fingerprint and time, so it rebuilds too.
- One stored keeper plan exists (1394563679466299392, version 6, with a capital section). Its share picture and description now drop the section before drawing, and the card height already allows for that.

SHARED FILES

- lib/league-power-pulse.ts: coherent. This batch's part is the fingerprint line and its comments. The engine batch changes only the age rule. They touch different checks and do not affect each other.
- components/bottom-sheet.tsx: coherent. The width watch uses the other batch's onClose ref, the focus effect no longer depends on onClose, and the check for a dialog on top correctly skips the sheet's own dialog element. The last-tapped listener runs only while the sheet is closed and is removed. If split into two commits, the M-Z02-2-1 part goes first.

CHECKS

- vitest on chopped, Power Pulse, Blueprint, FAAB, lineups, both sheet tests and og/blueprint: 71 files, 912 tests pass.
- npx tsc --noEmit -p . fails, only in files outside this batch: components/admin/membership-settings-form.tsx and lib/admin-number-setting.test.ts.
- Database: SELECT only.

NOT CHECKED

- No browser, phone or screen reader.
- npm run verify:idp-invariant was not run and is still due.
- Sleeper was not called, so leagues we last synced weeks ago are judged on that copy.
- The settled-week figures in finding 2 are worked out from stored scores and the code, not read off a page.
