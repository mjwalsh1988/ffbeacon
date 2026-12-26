Review M-WF14-1 (issues 362 and 363)

VERDICT: fix two medium findings, then ready. Nothing high. The nightly job is safe on a
normal night, no live setting is refused by a new range, and no membership price or sales
switch can move by accident.

FINDINGS

1. Medium. The floor stop looks at the whole run at once, so one ruined position or one
   ruined board still publishes. lib/beacon/floor-guard.ts:19-22.
   The new factor ranges already block a factor that floors everyone, so the main way left
   to flatten values from admin is a value band, and bands are per position and optionally
   per format.
   Failure case: in the bands editor (components/admin/value-bands-editor.tsx:80) an admin
   empties both WR global boxes and saves. Number("") is 0 twice, upsertValueBand
   (app/admin/beacon/actions.ts) only checks ceiling >= floor, so 0 and 0 is stored. The next
   run clamps every WR to 0. WR is 1862 of 5040 skill rows (37 percent), under the 50 percent
   limit, so the run publishes every WR at 0. A single board fully floored is at most 612 of
   5040 (12 percent) and also passes.
   Fix:
   a. Apply the same test to each format and position group of 20 or more rows. It is safe at
      50 percent: over the last 90 days the worst single group was 22.1 percent (RB), then WR
      20.3, TE 3.8, QB 0. Name the format and position in the error.
   b. In upsertValueBand refuse a blank or non-finite floor or ceiling. The client sends
      Number(text), so the blank must be caught in the editor or the raw text sent. This is
      the same blank box fault as #362 in the same admin area, but the brief does not name
      this form, so the planner should confirm it belongs in this batch.

2. Medium. Membership settings: a stored row that fails validation now shows no form and the
   wrong reason. app/admin/membership/settings/page.tsx:28-37 and 61-62.
   loadMembershipSettingsStrict throws both for a failed read and for an invalid row
   (lib/membership/settings.ts:52), and the page treats both as unread. The admin is told to
   reload, reloading never helps, and the form that could repair the row is gone. In that
   state a server that has not read a good row uses the closed defaults, so sales are off
   there. The old page kept the form. The build report says an invalid row shows the defaults
   with a warning; that is true of six forms, not this one.
   Not happening today: the live row is valid.
   Fix: parse version.stored from the one readSettingsRow call with membershipSettingsSchema
   (this also removes the second read), and tell unread from invalid. For an invalid row
   either show the form with the "invalid" notice, as the other forms do, or, since this is
   money, keep the form hidden with a sentence that says the stored settings are not valid and
   have to be repaired in the database. The first matches the other pages. Note that the
   defaults have sales off, so saving that form would turn sales off; the notice must say so.

3. Low. Some ranges allow a setting that has no sensible meaning. lib/admin-number-setting.ts.
   - factor_max down to 0.8 and factor_min up to 1.2 (lines 17-18). A player with no signal
     has a factor of exactly 1, so a maximum under 1 cuts every player and a minimum over 1
     raises every player, on every board, in one night. Suggest factor_min 0.1 to 1 and
     factor_max 1 to 5.
   - ai_max_calls up to 10000 (line 22). Each call costs money; live is 60. Suggest 1000.
   - signal_check_autocomplete_min from 1 (line 80). app/api/signal-check/search/route.ts:68
     never goes below 3, so 1 or 2 says Saved and does nothing. Suggest 3 to 10.

4. Low. A save that lands but whose answer is lost leaves the form on the old version. The
   retry is refused with "Nothing was saved", although the first save is stored. Power Pulse
   and On The Clock also tell the admin to try again after a lost connection. Nothing is
   lost, but the message is untrue. Suggested wording for SETTINGS_CHANGED
   (lib/admin-settings-row.ts:31): "These settings were changed after this page was opened,
   possibly by your own last save. This save was not stored. Reload the page to see the
   current ones."

5. Low. The guard's comment and the build report overstate how clean a normal night is.
   floor-guard.ts:7 says almost nobody sits on the floor. 63 of the last 88 runs had floored
   skill rows, the last on 2026-12-17. The threshold is still far away (below), but the
   comment should carry the measured figure, because the next person to tighten the limit
   will read it.

6. Low. Test gaps. assertNotFloored is tested alone; nothing runs runCalculateBeaconValues
   with a flattened board to prove that no value or pick row is written and the run row says
   error. Nothing covers the membership page for an unread or an invalid row.

POINT 1: THE NIGHTLY STOP

When it stops: after every board is built in memory, it takes the QB, RB, WR and TE rows of
all boards together. If there are 20 or more and strictly more than half have a rounded value
at or below their own band floor, it throws. Exactly half passes. Kickers and defenses are
left out, and the position lookup covers every player, so they are not miscounted.

What a stop writes: no player_value_history row and no draft_pick_values row, because the
check is before both writes. Values are added per run time and never overwritten, so the
previous run's values stay the latest, and the 10:00 job builds rankings and trends from
them. Two things are written before it, as with any earlier failure in this job: the stat
profiles (rebuilt nightly from stats, not from these settings) and any cached AI answers.
Neither is a value.

How the owner hears: the catch marks beacon_value_runs as error with the message and
rethrows, recordCronRun stores the run as error, and the 16:00 UTC health job emails a daily
job whose newest run failed (findFailingJobs, lib/cron-health.ts:238). So the email comes
about six and a half hours after the 09:30 run, not at once. From the admin recompute button
the message shows on the page.

Distance from the limit, latest run (2026-12-25), skill rows at the floor:
- dynasty-ppr-sflex 0 of 612, lowest value 9
- dynasty-ppr-std 0 of 612, lowest 8
- dynasty-ppr-tep 0 of 612, lowest 8
- dynasty-ppr-tep-sflex 0 of 612, lowest 9
- bestball-dynasty-ppr-sflex 0 of 612, lowest 9
- redraft-ppr-std 0 of 330, lowest 132
- redraft-ppr-sflex 0 of 330, lowest 128
- redraft-ppr-tep 0 of 330, lowest 132
- redraft-ppr-tep-sflex 0 of 330, lowest 128
- bestball-ppr-std 0 of 330, lowest 132
- bestball-ppr-sflex 0 of 330, lowest 128
Over 88 runs in 90 days the worst whole run was 9.1 percent and the worst single board 14.8
percent, against a limit of 50. The floor counted here is today's skill floor of 1.
Formats with many floor values: 5 kickers a board sit at 0 or 1 and are not counted. FF
Beacon has no IDP board in this job. The deepest boards are the 612 player ones above.

POINT 2: RANGES

No live value is outside its range, and no live pair is reversed. The brief gives no
numbers, so EVERY range below is the builder's choice and needs the owner's agreement. Those
marked "natural" follow from what the setting is (a share, a weekday, an hour) or from a
limit the code already has.
Format: setting, range, live value.

Value engine
- factor_min, 0.1 to 1.2, 0.5 (see finding 3)
- factor_max, 0.8 to 5, 1.5 (see finding 3)
- pick_value_multiplier, 0.1 to 3, 0.85
- min_players_for_quantile, whole 2 to 1000, 30
- ai_adjustment_bound, 0 to 1, 0.12 (natural)
- ai_max_calls, whole 0 to 10000, 60 (see finding 3)
- ai_min_mover, 0 to 10, 0.05
- ai_min_spread, 0 to 10, 0.15
- tep_min_base_pts, 0 to 1000, 100
- tep_value_cap, 0 to 1, 0.33 (natural)
- tep_value_sensitivity, 0 to 5, 0.55
- stale_after_days_daily, whole 1 to 365, 3
- stale_after_days_weekly, whole 1 to 365, 10
- stale_after_days_default, whole 1 to 365, 8

Calibration
- calibration_drift_alert_streak, whole 1 to 365, 3
- calibration_drift_mean_abs, 0 to 10000, 100
- calibration_drift_player_max, 0 to 10000, 500
- calibration_drift_pct_250, 0 to 1, 0.02 (natural)
- calibration_drift_min_spearman, 0 to 1, 0.993 (natural)
- calibration_drift_redraft_mean_abs, 0 to 10000, 120
- calibration_drift_redraft_player_max, 0 to 10000, 700
- calibration_drift_redraft_pct_250, 0 to 1, 0.08 (natural)
- calibration_drift_redraft_min_spearman, 0 to 1, 0.992 (natural)
- calibration_grid_points, whole 3 to 501, 41
- calibration_max_age_days, whole 1 to 3650, 45
- calibration_min_shared_players, whole 1 to 5000, 100
- calibration_rebuild_days, whole 1 to 3650, 30

Beacon Brief (every setting whose description gives 0 a meaning still accepts 0)
- bb_alert_cooldown_minutes, whole 0 to 10080, 360
- bb_article_jobs_per_run, whole 1 to 100, 5
- bb_backfill_count, whole 0 to 100, 1
- bb_context_threshold, 0 to 10, 1
- bb_deletion_sweep_interval_minutes, whole 1 to 10080, 60
- bb_deletion_sweep_max_ids, whole 1 to 10000, 300
- bb_deletion_watch_days, whole 0 to 365, 7
- bb_discord_coalesce_minutes, whole 0 to 1440, 3
- bb_discord_edit_window_minutes, whole 0 to 1440, 10
- bb_discord_hold_seconds, whole 0 to 3600, 120
- bb_discord_jobs_per_run, whole 1 to 100, 25
- bb_discord_pace_ms, whole 0 to 60000, 1000
- bb_event_key_window_hours, whole 0 to 2160, 72
- bb_followup_lookback_hours, whole 0 to 2160, 12
- bb_match_candidate_limit, whole 0 to 50, 5
- bb_match_similarity_threshold, 0 to 1, 0.3 (natural)
- bb_max_items_per_run, whole 1 to 1000, 50
- bb_max_post_age_minutes, whole 0 to 10080, 180
- bb_merge_block_relevance_tier, whole 0 to 10, 0
- bb_patch_max_age_minutes, whole 0 to 10080, 120
- bb_player_article_cap_per_day, whole 0 to 100, 3
- bb_queue_max_attempts, whole 1 to 100, 5
- bb_relevance_threshold, whole 0 to 3, 2 (natural)
- bb_research_gate_min_post_chars, whole 0 to 10000, 180
- bb_research_max_searches, whole 0 to 20, 2
- bb_stale_processing_minutes, whole 1 to 1440, 10
- bb_worker_max_runtime_ms, whole 1000 to 800000, 50000
- bb_x_probe_interval_minutes, whole 1 to 1440, 15

Brief Desk
- bd_min_relays, whole 0 to 1000, 6
- bd_relay_headline_max, whole 40 to 1000, 240 (40 is natural, the code has it)
- bd_run_hour_et, whole 0 to 23, 9 (natural)
- bd_run_weekday, whole 0 to 6, 2 (natural)

Signal Check
- signal_check_autocomplete_min, whole 1 to 10, 4 (see finding 3)
- signal_check_margin_precision, whole 0 to 4, 1
- signal_check_max_assets_per_side, whole 1 to 50, 12
- signal_check_confidence_high_min, 0 to 100, 70 (natural)
- signal_check_confidence_low_max, 0 to 100, 40 (natural)
- signal_check_pileon_curve_base, 0 to 1, 0.75 (natural)
- signal_check_pileon_max_penalty, 0 to 100, 40 (natural)
- signal_check_pileon_min_assets, whole 1 to 50, 4
- signal_check_pileon_top_k, whole 0 to 50, 2
- signal_check_quality_base_weight, 0 to 1, 0.1
- signal_check_quality_display_threshold, 0 to 100, 3.3 (natural)
- signal_check_quality_max_adjustment, 0 to 10000, 300
- signal_check_quality_min_assets, whole 1 to 50, 2
- signal_check_quality_package_threshold, 0 to 100, 50 (natural)
- signal_check_quality_peak_exponent, 0 to 20, 6
- signal_check_quality_peak_slack, 1 to 3, 1.05
- signal_check_quality_peak_weight, 0 to 1, 0.05
- signal_check_quality_pool_padding, 0 to 10000, 80
- signal_check_quality_scale_exponent, 0 to 10, 1.3
- signal_check_quality_scale_weight, 0 to 1, 0.05
- signal_check_shape_best_share, 0 to 100, 60 (natural)
- signal_check_shape_pick_share, 0 to 100, 50 (natural)
- signal_check_blowout_threshold, 0 to 1000, 20
- signal_check_neutral_threshold, 0 to 100, 3

Each box saves alone, so even a value out of range would block only its own box. Every live
number key has a range; a key added later accepts any number that is not blank, as the brief
asks. Text settings may still be blank, so clearing calibration_format_slugs works.

POINT 3: MEMBERSHIP

- There is no stricter validation here. The field rules in form-model.ts are unchanged; the
  batch adds only the version check.
- I ran the live row (sales on, start date 2027-02-01, the rest defaults) through the form
  and back: identical, with sales on, step down 750 cents and minimum 100 cents.
- Product prices are in the products table, which this action only reads.
- Every refusal returns before the one write. The write is a single conditional statement,
  so a refused save changes nothing.
- The version is read before the settings, so a save landing between the two is refused. The
  paywall date question keeps the same version on the second send.

POINT 4: ISSUE 363

- The seven other forms read fresh, tell a failed read from no row, and hide the form on a
  failed read. This is the shape of 81295019, with the version check added. The Power Pulse
  loader from that commit is replaced and nothing still calls it.
- Manager Pulse already did this (lib/manager-pulse/settings.ts:63 and 101). Confirmed.
- Public loaders are unchanged by this batch.
- No trigger touches these tables, and the version keeps its full precision from read to
  write, so an unchanged row is never refused. Each form takes the new version after a save.
- The live FAAB, On The Clock, Signal Scout, Would You Rather and Power Pulse rows all pass
  their save checks, run through the real validators (FAAB help text shortened in my copy).
  Long Shot and Beacon Ranker have no stored row, so their first save inserts.
- A tab left open across the deploy sends no version and is refused, which is safe.
- Reset in On The Clock and Signal Scout no longer turns the feature off after a failed read.

POINT 5: FILES HOLDING TWO BATCHES' HUNKS

- lib/faab/settings.ts: one console.error line in loadFaabSettings is M-Z12-2-1. The import
  and readFaabSettingsForEdit are this batch.
- app/admin/beacon/actions.ts: the recomputeBeacon hunk (failedSteps from the rankings step)
  is another batch's and appeared while I was reviewing. The import and the
  updateBeaconSetting hunk are this batch.
Only this batch's hunks: app/admin/signal-check/actions.ts, lib/power-pulse/settings.ts,
lib/signal-scout/settings.ts, lib/on-the-clock/settings.ts, lib/calculate-beacon-values.ts.
lib/signal-check/settings.ts is changed but belongs wholly to M-Z11-2-1.
Other batches are still editing, so check again when splitting the commits.

OTHER CHECKS

- Admin is checked first in every changed action. No guard test or allow list was touched and
  no test was weakened.
- Notices use role alert, saves report through the live text each form already had, theme
  tokens only, times through lib/datetime.ts, plain ASCII in the new files.
- tsc clean. eslint clean on the batch's files. vitest: 221 files, 2830 tests passed, then 33
  files, 243 tests passed. These ran before the other batch's recomputeBeacon hunk was seen.

NOT CHECKED

- No browser or screen reader pass, and no real save against the database.
- The failure email was traced in code, not sent.

NOTICED, NOT THIS BATCH

- The FAAB settings number box turns a blank into 0 when focus leaves it
  (app/admin/faab/faab-settings-manager.tsx:60). The schema refuses 0 only where 0 is out of
  range. The other settings forms have similar boxes that I did not check.
