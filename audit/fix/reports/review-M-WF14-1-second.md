Second review M-WF14-1 (issues 362 and 363)

VERDICT: not ready to commit. Fix three medium findings first. Nothing high. The membership
save path is sound, and the nightly stop cannot fire on any night on record.

FINDINGS

1. Medium. Two tests in the batch fail, so npm test fails.
   app/admin/on-the-clock/actions.test.ts:100, "refuses a save when the row has changed" and
   "refuses a reset when the row has changed". They expect "Nothing was saved", but review fix 4
   changed that sentence to "This save was not stored" (lib/admin-settings-row.ts:31). The code
   is right and the test text is old. The build report says the related tests passed.
   Fix: expect the SETTINGS_CHANGED constant, so the wording and the test cannot part again.

2. Medium. The floor stop reads a band the engine does not use on derived boards, so one
   harmless band row can stop every value on the site.
   lib/calculate-beacon-values.ts:720-730 with 675-717.
   Seven of the eleven boards are copied from a baseline board (lib/beacon/derived-formats.ts).
   The copy never applies the derived board's own band. The guard still compares the copied
   values with that band's floor.
   Failure case: on the Value bands page the "Add per-format override" form starts on TE and
   lists every FF Beacon format, derived ones included. The admin adds TE, dynasty-ppr-tep,
   floor 500, ceiling 10000. It says "Override saved." The band changes no value, but 67.7
   percent of that group is at or below 500 today, so the next run throws and all 11 boards and
   the picks stay on the old values every night until the row is changed. The page has no
   delete for a band row.
   Fix: judge only the boards that are not in DERIVED_SLUGS. A derived board copies rows
   already judged, and the tight end boost only raises a value, so nothing is lost. Add a test
   with a derived board that has its own floor.

3. Medium. A collapse onto the ceiling is saved and published.
   app/admin/beacon/actions.ts:210 and lib/beacon/floor-guard.ts:30.
   The action asks only that the ceiling is above the floor. The guard looks only at the floor.
   Failure case: the admin means 10000 and saves the global RB row as floor 1, ceiling 10. It
   is accepted. RB values are scaled with the QB band and then clamped to 10. The median
   dynasty RB is 122 and the median redraft RB is 2502, so most RBs publish at exactly 10. None
   of those is at the floor of 1, so the guard passes and rankings and trends are built from
   it. A ceiling of 0 with a floor of -1 is also accepted and puts the whole position at 0.
   This is the same damage as issue 362 by the other end of the band. The brief names only the
   floor, so the planner may choose to take it as a follow-up.
   Fix: have the guard count a row at or above its ceiling in a second tally with the same 50
   percent limit, and have the action refuse a floor under 0 and a ceiling over 10000.

4. Low. A modest floor raise passes the form and then stops the nightly run.
   With today's data a dynasty TE floor of 114, or an RB floor of 122, puts half the group at
   the floor. On the worst night since June, 51.3 percent of one RB group was at or below 25.
   The stop is what was approved, and the error names the group, but the form only says
   "Saved". Fix: add a sentence to the band page description, for example "A recompute saves
   nothing when more than half of a position on one board would sit at its floor."

5. Low. A floor that is not a whole number hides a collapse. floor-guard.ts:30 compares the
   rounded value with the unrounded floor. With a floor of 1.5 every floored player is stored
   as 2, and 2 <= 1.5 is false, so nothing is counted. The action accepts 1.5.
   Fix: compare with Math.round(floor), or require whole numbers in the action.

6. Low. Membership, invalid row: a switch with a saved value that is not on or off is listed by
   name only. draftFromStored makes the sentence "The saved value is not on or off. The switch
   shows off.", but MembershipSettingsToggle has no error prop
   (components/admin/membership-settings-toggle.tsx) and the form does not pass one, so nobody
   ever sees it. The notice meanwhile says "Every box and switch shows what is saved."
   (components/admin/membership-invalid-notice.tsx:8), which is untrue for that switch.
   Failure case: sales.enabled is stored as "yes". The list says "Sell memberships" with no
   reason, the switch shows off, and a save goes through with sales off. The site already
   treats sales as off in that state, and the live row is a real true, so nothing is wrong now.
   Fix: print the message beside the name in the notice list, or give the toggle an error.
   The build report's "marks each one" is true of boxes only.

7. Low. Power Pulse never reports an invalid stored row. readPowerPulseSettingsForEdit always
   returns invalid: false (lib/power-pulse/settings.ts), and mergePowerPulseSettings turns a
   section of the wrong type into defaults without a word. The build report says every invalid
   row shows a warning. The live row is valid.
   Fix: set invalid from validatePowerPulseSettings on the merged document, plus a check that
   the stored value is an object, and show the notice.

POINT 1: THE FLOOR STOP

Order of writes in runCalculateBeaconValues:
- The run row is inserted as "running".
- Stat profiles are rebuilt, and AI answers are cached if AI is on (it is off).
- All boards are built in memory, derived ones included.
- The guard runs.
- player_value_history is written, then draft_pick_values.
So no value and no pick is written before the guard. There is no partial format, because the
guard judges all boards before the first write. Values are stored per run time, so the previous
run stays the latest.

Reaching the owner: the catch marks beacon_value_runs as error with the message and rethrows.
recordCronRun stores the run as error and emails the owner straight away through
maybeAlertCronFailure (lib/cron-runs.ts:642), at most once per job per cooldown. The first
review said the email comes at 16:00 UTC; the daily digest is the second notice, not the first.
The message names the format slug and the position. In the admin recompute the error is returned
to the page, and rankings and trends are not run.

Groups left out:
- Kickers and defenses. Their floor is 0 and they sit near it on a normal night. A collapse in
  them alone would publish, which the brief asked for. It cannot hide a skill collapse, because
  each group has its own count.
- Defenders. This job writes none.
- Groups under 20 rows. The smallest group ever stored is 27, so none is skipped today. A group
  that shrinks because a source is missing is not judged. That was so before this batch.
- A player whose position is unknown counts as WR, the same default the engine uses.

Measured with a read-only query, value at or below 1:
- Last 90 days, 88 runs, 11 boards: RB 22.1 percent (dynasty-ppr-sflex, 2026-11-26), WR 20.3,
  TE 3.8, QB 0. This confirms the builder's figures.
- All history since 2026-06-13, so June, July and August are in it: the same four worst
  figures. Smallest groups: TE 27, QB 33, RB 59, WR 78.
With the live bands an offseason night or a thin position does not come near 50. TE, the
thinnest, has never passed 3.8. The false stops I found need a band edit (findings 2 and 4).

POINT 2: VALUE BANDS

Blank, spaces only, non-numeric, equal and upside-down bands are refused in the server action,
after the admin check and before any database call. Both forms send the text. The gaps are in
findings 3 and 5.

POINT 3: MEMBERSHIP

- Order in the action: admin check, form shape, schema, review products, paywall date question,
  then one conditional write. Every refusal comes before the write.
- Failed read: no form, and "What a buyer sees today" is hidden. The page writes nothing.
- Invalid row: the form holds the stored values. A price that is text, negative, fractional,
  null or too large is refused on save and never becomes another price.
- Another field: the whole document is saved, so stored prices and the sales switch go back as
  they were. The update also requires updated_at to match, so a stale form cannot overwrite.
- The live row holds only sales on and the 2027-02-01 date. The first save writes the rest of
  the defaults out in full. The figures stay the same, but a later change to a code default will
  no longer reach that row. It worked that way before this batch.
- Product prices and Stripe ids are not in this document. The action reads the products table
  and writes only membership_settings.
- A failed read of the saved date makes the action ask about sold memberships. It does not
  assume that nothing changed.

POINT 4: RANGES

I compared the live value of each number setting with the table. Every one is inside its range
and both pairs are in order. No range needs to be widened, and I found no likely setting that
is refused. Checked against the setting's own description:
- Zero is accepted where the description gives it a meaning: bb_backfill_count,
  bb_discord_coalesce_minutes, bb_discord_edit_window_minutes, bb_discord_hold_seconds,
  bb_discord_pace_ms, bb_max_post_age_minutes, bb_patch_max_age_minutes,
  bb_player_article_cap_per_day, bb_research_gate_min_post_chars, bb_research_max_searches,
  bb_merge_block_relevance_tier.
- signal_check_blowout_threshold says "Set high to effectively disable"; 1000 allows that.
- bb_merge_block_relevance_tier says to go above 3 to bring the block back; 10 allows that.
- signal_check_autocomplete_min from 3 matches the search route, which never goes lower.
- factor_min up to 1 and factor_max from 1 both allow "no adjustment in this direction".
Two the owner may want to know about, neither a fault:
- pick_value_multiplier starts at 0.1, so picks cannot be set to 0 on purpose.
- ai_max_calls stops at 1000 calls a run.

POINT 5: LOADERS

- The eight edit loaders are uncached and return a failure as a failure. No row counts as
  defaults, which the brief asks for.
- The value engine throws when its settings cannot be read, and a failed read is not memoized.
- The membership strict loader throws and is not memoized on failure.
- The public loaders for the games and tools still return defaults after a failed read, and
  FAAB, for one, holds them for up to a minute. The brief says to leave those as they are.

POINT 6: OTHER BATCHES' HUNKS

- app/admin/beacon/actions.ts: the recomputeBeacon hunk (now lines 354-356, failedSteps) is
  another batch's. The import, updateBeaconSetting and upsertValueBand hunks are this batch.
- lib/faab/settings.ts: the console.error line in loadFaabSettings ("settings read failed,
  using defaults") is another batch's. The import and readFaabSettingsForEdit are this batch.
- app/admin/brief-desk/actions.ts: the EditRelayResult type and the editRelay return line
  (note and warning) are another batch's. The first review did not list this file. The import
  and the updateBriefDeskSetting hunk are this batch.
- lib/signal-scout/settings.ts and app/admin/signal-check/actions.ts: this batch only.

CHECKS RUN

- tsc: clean.
- vitest on the batch's tests and the app/admin/beacon, membership and on-the-clock folders:
  17 files, 220 passed, 2 failed (finding 1).
- No guard test or allow list is changed in the files I read.

NOT CHECKED

- Browser, screen reader, a real save, and the failure email (read in code only).
- eslint was not run.
- Findings 2, 3 and 5 are from reading the code and the live figures. I did not run them as
  tests.

NOTICED, NOT THIS BATCH

- Two more boxes on the FF Beacon admin pages turn a blank into 0: the signal weight and
  confidence cap (components/admin/signal-weights-table.tsx:85) and the manual signal magnitude
  (components/admin/manual-composer.tsx:104). The server accepts 0 for each. A blank weight
  drops that source from the blend. A blank multiplier puts that player at the floor.
