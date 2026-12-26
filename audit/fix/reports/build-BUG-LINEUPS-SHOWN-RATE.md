Batch BUG-LINEUPS-SHOWN-RATE: Lineups player window shows the old availability rate

DATABASE STEP
None. Nothing was written to the database.

Audit list
This was not a listed finding. No entry in audit/FINDINGS.md, findings.json,
findings-raw or fix/issues covers it, so it has no number or severity.
audit/fix/reports/build-M-DATA-03-1.md (the build for audit 88 and 89) noted that
lib/league-lineups/build.ts carries the old rate "but do not print it". It does
print it. It is recorded in investigate-SHOWN-RATE.md and audit/HANDOFF.md.

What changed
- lib/league-lineups/data.ts: calls loadShownAvailability (the reader the other
  player windows use) for the roster and for the free agents, with the same
  scoring keys and projection source as the accuracy read, and passes the map on.
- lib/league-lineups/build.ts: the window's figure and ruled-out count come from
  that map only. With no stored shown rate the window says "Not available" (the
  dialog's existing words). The old rate is not used as a fallback.
- lib/projections/shown-availability.ts: header comment only.
The projections and lineup math still read availability_rate. Label and layout
are unchanged.

Cache
The Lineups view is built on each request (no unstable_cache around
loadLineupView), so there is no cache key to version.

Visitor-facing sentences
No new or changed wording. The window now prints the existing sentences with the
shown rate, including "or ruled out" when ruled-out weeks are counted.

Tests
- build.test.ts: the shown rate and ruled-out count are used where old and shown
  rates differ, projected points are the same, and no shown rate gives null.
- data.test.ts: a roster player and a free agent both carry the shown rate.

Checks
- npm run typecheck: passed after the edits. A later tsc run failed in
  scripts/repair-draft-snapshot-grades.ts (line 302), an untracked file from
  other work that appeared in the tree while this piece was running.
- eslint on the five changed files: clean.
- vitest lib/league-lineups, components/league-lineups and
  shown-availability.test.ts: 18 files, 173 tests passed.
- npm run verify:idp-invariant: every sampled ordinary league is identical.
- Full suite, build and a browser check not run.

Noticed, not fixed
- Who Should I Start (lib/start-sit/load.ts, lib/breakdown/load-extras.ts) and
  the matchup window (lib/league-schedule/matchup.ts) fall back to
  availability_rate when there is no shown rate (failed read or row not
  recalculated). In that one case they show the old figure and Lineups says
  "Not available".
- Other places that show the old rate to a person. None is a one-line
  pass-through, because the same field also drives the model and the sentence
  says "weeks he was projected for":
  - lib/faab/signals.ts line 140 (FAAB signal sentence).
  - lib/draft-value/verdict.ts line 136 (draft value sentence, fed from
    lib/draft-value/build.ts).
  - app/tools/on-the-clock/player-spotlight.tsx line 451 ("On the field") and
    lib/on-the-clock/rationale.ts line 640, fed from
    lib/on-the-clock/projection-board.ts line 401.
- lib/start-sit/toughest-calls.ts carries the old rate; no component prints it.
- lib/projections/shown-availability.ts, with several IDP scoring keys: if a
  lower-priority row is read first and the preferred row has a null shown rate,
  the lower row's figure stays in the map.
