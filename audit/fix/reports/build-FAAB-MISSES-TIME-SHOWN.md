Batch FAAB-MISSES-TIME-SHOWN: "Misses time" also appears for ruled-out weeks, bid unchanged

DATABASE STEP
None. No migration, nothing written. Read-only selects only.

Owner decision (review-BUG-LINEUPS-SHOWN-RATE item 9, choice 2)
lib/faab/signals.ts, availabilitySignal. Before: the line appeared only when the
model's availability_rate was under the threshold. Now: it appears when that
rate or the stored shown rate is under it. The threshold is the same test on the
same setting (signals.availability.neutral). The multiplier comes from the
model's rate as before, and is exactly 1 when only the shown rate is under. The
label, tone and spread are those of today's line. A missing or unread shown
rate neither creates nor removes a line.

lib/faab/outlook.ts and lib/faab/league-faab.ts already passed the shown rate
from lib/projections/shown-availability.ts, so only their comments changed. Both
go through buildSignals.

Cache
No key to version. The signals are built on every request. The unstable_cache
entries in lib/faab hold projections, player lists, defenders and market priors,
none of which changed shape.

Visitor-facing sentence (wording unchanged, now shown to more players)
"Played only 58% of the weeks he was projected or ruled out for. Points you
cannot start are points you did not buy."

Live check (read-only; source sleeper, season null, pts_ppr)
The live FAAB settings row has no availability override, so the default 0.85
applies and the line starts under 80.75%. These are stored figures put through
the rule, not a browser check.
- Malik Willis: old 100%, shown 58%, 5 weeks ruled out. Gets the line with 58%,
  multiplier 1.
- Jimmy Horn Jr.: old 78%, shown 71%. Keeps the line and his discount
  (multiplier about 0.987).
- Josh Allen and Amon-Ra St. Brown: 100% and 100%. No line.

Players who gain the line
- Offense and kickers (pts_ppr): 178 (QB 31, RB 40, WR 70, TE 34, K 3).
- Defenders (idp123): 236.
These match the review's estimates. Nobody who has the line today loses it.

Tests
- signals.test.ts: shown rate alone (line, multiplier 1, same combined
  multiplier and spread, including a missing model rate); model rate alone and
  both (same discount); neither; missing shown rate; failed read.
- league-faab.calculation.test.ts: the whole league report with a shown-only
  line equals the report without it in every other field.
- The existing tests for the model-rate trigger pass unchanged.

Checks
- npm run typecheck: clean.
- eslint on the five changed files: clean.
- vitest lib/faab, components/faab, app/tools/faab: 52 files, 724 tests passed.
- Full suite, build and a browser check not run.

Review fixes (review-FAAB-MISSES-TIME-SHOWN.md)
- Medium: a shown-only line now has tone "neutral" (dash, not a red down arrow)
  and a new last sentence. It reads, for Malik Willis: "Played only 58% of the
  weeks he was projected or ruled out for. This does not change the suggested
  bid." A line from the model's rate keeps tone "bad" and today's sentence. This
  replaces the sentence and the "tone is today's" statement above.
- Low: the header comment in components/faab/signal-list.tsx no longer says
  every line moved the number.
- Tests: signals.test.ts expects the neutral tone and new sentence, and the old
  tone and sentence on a moving line. The whole-report comparison now also runs
  for a chopped league.
- Checks: typecheck clean, eslint clean on the changed files, vitest lib/faab,
  components/faab, app/tools/faab: 52 files, 725 tests passed. No bid figure
  changed.
