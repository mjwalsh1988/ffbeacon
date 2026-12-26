Build report M-WF14-1 (issues 362 and 363)

Issue 362: blank and out of range numbers

Changed:
- lib/admin-number-setting.ts (new): refuses a blank box (trimmed), holds known keys to a range, and holds two pairs (factor_min not above factor_max, signal_check_confidence_low_max not above signal_check_confidence_high_min). A key with no range accepts any number that is not blank.
- lib/admin-number-setting-check.ts (new): the same check plus the read of the paired row.
- app/admin/beacon/actions.ts, app/admin/signal-check/actions.ts, app/admin/brief-desk/actions.ts: use it for number settings. Text and boolean settings are unchanged, so a blank calibration_format_slugs still saves.
- lib/beacon/floor-guard.ts (new) and lib/calculate-beacon-values.ts: a recompute throws before writing when more than half of the QB, RB, WR and TE rows are at the band floor (20 rows minimum). Checked live (SELECT only): no skill row in the latest run is at or near the floor, in any format.
- components/admin/setting-field.tsx needed no change; it already shows the action's error.

Owner should agree to the ranges (all current live values are inside them). The main ones: factor_min 0.1 to 1.2, factor_max 0.8 to 5, pick_value_multiplier 0.1 to 3, ai_adjustment_bound 0 to 1, tep_value_cap 0 to 1, signal_check_max_assets_per_side 1 to 50. The full table is NUMBER_SETTING_RANGES in lib/admin-number-setting.ts.

New sentences:
- "Enter a number. An empty box is not saved."
- "Enter a number from {min} to {max}."
- "Enter a whole number from {min} to {max}."
- "The adjustment factor minimum cannot be above the maximum."
- "The low confidence score cannot be above the high confidence score."
- "The related setting could not be read, so nothing was saved."
- "FF Beacon values were not saved: {n} of {total} QB, RB, WR and TE values are at the lowest allowed value. Check the adjustment factor settings and the value bands."

Issue 363: settings forms overwriting real settings

Manager Pulse already did all of this (lib/manager-pulse/settings.ts readManagerPulseSettingsForEdit and saveManagerPulseSettings), so it is unchanged.

Built for Signal Scout, Long Shot, Would You Rather, FAAB, On The Clock, Power Pulse, Beacon Ranker and Membership:
- lib/admin-settings-row.ts (new): uncached read that reports failure, and a write that only lands if updated_at is still what the form was filled from (insert when there was no row). It returns the new updated_at.
- Each lib/*/settings.ts has a read...ForEdit loader; public loaders are unchanged. Power Pulse's loadPowerPulseSettingsStrict is replaced by readPowerPulseSettingsForEdit.
- Each page shows an alert in place of the form after a failed read (components/admin/settings-read-notice.tsx). Would You Rather also hides its Discord schedule line, and Membership hides "What a buyer sees today".
- A stored row that fails validation shows the defaults with a warning. The form is kept so it can be repaired.
- Each form sends its version and takes the new one after a save.
- On The Clock and Signal Scout reset also take the version, and now refuse when the current settings cannot be read (before, a failed read turned the tool or game off).
- Membership used to show the form on a failed read with "Saving now replaces what is stored". It now shows no form.

No database change. All these tables already have updated_at and no trigger touches it.

New sentences:
- "These settings were changed after this page was opened. Nothing was saved. Reload the page to see the current ones." (same wording Manager Pulse already uses)
- "The saved settings could not be read, so the form is not shown. Reload this page to try again."
- "The saved settings do not pass the current checks, so this form shows the defaults. Saving replaces what is stored."
- "The saved settings could not be read, so nothing was reset. Try again."

Tests
- New: lib/admin-number-setting.test.ts, lib/admin-settings-row.test.ts.
- Updated for the new signatures: app/admin/on-the-clock/actions.test.ts (plus conflict and failed reset cases), app/admin/membership/settings/actions.test.ts, components/admin/membership-settings-form.test.tsx, app/admin/settings-lost-connection.test.tsx, lib/membership/fulfillment.test.ts.
- tsc clean. eslint clean on the touched folders. vitest on app/admin, components/admin and the touched lib folders: 258 files, 3474 tests passed.
- An earlier wider run that included lib/beacon-brief had one failure, lib/beacon-brief/article-cache-writes.test.ts ("clears the cache when a backfill replaces a live edition"). It is another builder's untracked test over lib/brief-desk/backfill.ts, which this batch did not edit.
- Not checked in a browser or with a screen reader.

Noticed, not fixed
- Other admin forms also save a whole settings document with no version check: draft value, league blueprint, league relay, market signals, league view alerts and commerce settings.
- Signal Check's neutral threshold can be set above its blowout threshold.

Review fixes

1. Floor stop. lib/beacon/floor-guard.ts now judges each format and position with 20 or more rows. The run writes nothing and names each group over half. Only QB, RB, WR and TE count. Read-only query over the last 90 days (88 runs, all 11 boards, floor of 1): no group trips it. Worst was 22.1 percent (RB, dynasty boards), then WR 20.3, TE 3.8, QB 0. The latest run is 0 in every group.
The band form sends the box text, and upsertValueBand (app/admin/beacon/actions.ts) refuses blank, non-numeric, zero-width and upside-down bands.
2. Membership. A failed read shows no form. An invalid stored row shows the form holding the stored values, lists the fields to fix, and marks each one. Stored prices and the sales switch are carried as they are; a price of the wrong kind shows as text that a save refuses. A switch whose saved value is not on or off shows off and is listed.
3. Ranges tightened: factor_min 0.1 to 1, factor_max 1 to 5, ai_max_calls up to 1000, autocomplete 3 to 10. Every live value passes.
4. The changed-settings sentence now allows for your own last save.
5. The guard comment carries the measured figures. (The "no skill row near the floor" remark above was about the latest run only.)
6. Tests: lib/calculate-beacon-values.floor.test.ts (whole job: no value or pick write, run row error), app/admin/membership/settings/page.test.tsx (unread, invalid, valid), app/admin/beacon/value-band-action.test.ts, and more in form-model.test.ts and admin-number-setting.test.ts.

Checks: tsc clean, eslint clean, the related vitest run passed. Not checked in a browser or with a screen reader.

Changed or new admin sentences
- "These settings were changed after this page was opened, possibly by your own last save. This save was not stored. Reload the page to see the current ones."
- "FF Beacon values were not saved. Most values are at the lowest allowed value in: {format} {position} ({n} of {total}). Check the value bands and the adjustment factor settings."
- "Enter a floor and a ceiling. An empty box is not saved."
- "The floor and the ceiling must be numbers."
- "The ceiling must be higher than the floor." (was "Ceiling must be >= floor.")
- "The saved membership settings are not valid. Every box and switch shows what is saved. Fix what is listed here and save. Until then the site may treat memberships as not on sale."
- "The saved value is not on or off. The switch shows off."
- "{value} (not a month)"

Manager Pulse has its own copy of the old changed-settings sentence; not edited.

Ranges for the owner to agree (setting: range, live value)
- factor_min: 0.1 to 1, live 0.5
- factor_max: 1 to 5, live 1.5
- pick_value_multiplier: 0.1 to 3, live 0.85
- min_players_for_quantile: whole 2 to 1000, live 30
- ai_adjustment_bound: 0 to 1, live 0.12
- ai_max_calls: whole 0 to 1000, live 60
- ai_min_mover: 0 to 10, live 0.05
- ai_min_spread: 0 to 10, live 0.15
- tep_min_base_pts: 0 to 1000, live 100
- tep_value_cap: 0 to 1, live 0.33
- tep_value_sensitivity: 0 to 5, live 0.55
- stale_after_days_daily: whole 1 to 365, live 3
- stale_after_days_weekly: whole 1 to 365, live 10
- stale_after_days_default: whole 1 to 365, live 8
- calibration_drift_alert_streak: whole 1 to 365, live 3
- calibration_drift_mean_abs: 0 to 10000, live 100
- calibration_drift_player_max: 0 to 10000, live 500
- calibration_drift_pct_250: 0 to 1, live 0.02
- calibration_drift_min_spearman: 0 to 1, live 0.993
- calibration_drift_redraft_mean_abs: 0 to 10000, live 120
- calibration_drift_redraft_player_max: 0 to 10000, live 700
- calibration_drift_redraft_pct_250: 0 to 1, live 0.08
- calibration_drift_redraft_min_spearman: 0 to 1, live 0.992
- calibration_grid_points: whole 3 to 501, live 41
- calibration_max_age_days: whole 1 to 3650, live 45
- calibration_min_shared_players: whole 1 to 5000, live 100
- calibration_rebuild_days: whole 1 to 3650, live 30
- bb_alert_cooldown_minutes: whole 0 to 10080, live 360
- bb_article_jobs_per_run: whole 1 to 100, live 5
- bb_backfill_count: whole 0 to 100, live 1
- bb_context_threshold: 0 to 10, live 1
- bb_deletion_sweep_interval_minutes: whole 1 to 10080, live 60
- bb_deletion_sweep_max_ids: whole 1 to 10000, live 300
- bb_deletion_watch_days: whole 0 to 365, live 7
- bb_discord_coalesce_minutes: whole 0 to 1440, live 3
- bb_discord_edit_window_minutes: whole 0 to 1440, live 10
- bb_discord_hold_seconds: whole 0 to 3600, live 120
- bb_discord_jobs_per_run: whole 1 to 100, live 25
- bb_discord_pace_ms: whole 0 to 60000, live 1000
- bb_event_key_window_hours: whole 0 to 2160, live 72
- bb_followup_lookback_hours: whole 0 to 2160, live 12
- bb_match_candidate_limit: whole 0 to 50, live 5
- bb_match_similarity_threshold: 0 to 1, live 0.3
- bb_max_items_per_run: whole 1 to 1000, live 50
- bb_max_post_age_minutes: whole 0 to 10080, live 180
- bb_merge_block_relevance_tier: whole 0 to 10, live 0
- bb_patch_max_age_minutes: whole 0 to 10080, live 120
- bb_player_article_cap_per_day: whole 0 to 100, live 3
- bb_queue_max_attempts: whole 1 to 100, live 5
- bb_relevance_threshold: whole 0 to 3, live 2
- bb_research_gate_min_post_chars: whole 0 to 10000, live 180
- bb_research_max_searches: whole 0 to 20, live 2
- bb_stale_processing_minutes: whole 1 to 1440, live 10
- bb_worker_max_runtime_ms: whole 1000 to 800000, live 50000
- bb_x_probe_interval_minutes: whole 1 to 1440, live 15
- bd_min_relays: whole 0 to 1000, live 6
- bd_relay_headline_max: whole 40 to 1000, live 240
- bd_run_hour_et: whole 0 to 23, live 9
- bd_run_weekday: whole 0 to 6, live 2
- signal_check_autocomplete_min: whole 3 to 10, live 4
- signal_check_margin_precision: whole 0 to 4, live 1
- signal_check_max_assets_per_side: whole 1 to 50, live 12
- signal_check_confidence_high_min: 0 to 100, live 70
- signal_check_confidence_low_max: 0 to 100, live 40
- signal_check_pileon_curve_base: 0 to 1, live 0.75
- signal_check_pileon_max_penalty: 0 to 100, live 40
- signal_check_pileon_min_assets: whole 1 to 50, live 4
- signal_check_pileon_top_k: whole 0 to 50, live 2
- signal_check_quality_base_weight: 0 to 1, live 0.1
- signal_check_quality_display_threshold: 0 to 100, live 3.3
- signal_check_quality_max_adjustment: 0 to 10000, live 300
- signal_check_quality_min_assets: whole 1 to 50, live 2
- signal_check_quality_package_threshold: 0 to 100, live 50
- signal_check_quality_peak_exponent: 0 to 20, live 6
- signal_check_quality_peak_slack: 1 to 3, live 1.05
- signal_check_quality_peak_weight: 0 to 1, live 0.05
- signal_check_quality_pool_padding: 0 to 10000, live 80
- signal_check_quality_scale_exponent: 0 to 10, live 1.3
- signal_check_quality_scale_weight: 0 to 1, live 0.05
- signal_check_shape_best_share: 0 to 100, live 60
- signal_check_shape_pick_share: 0 to 100, live 50
- signal_check_blowout_threshold: 0 to 1000, live 20
- signal_check_neutral_threshold: 0 to 100, live 3

Second review fixes

Correction: the "Review fixes" line saying the related tests passed was wrong. Two On The Clock tests failed after the sentence change.

1. Those tests now expect the SETTINGS_CHANGED constant. The new sentence is the intended one.
2. The floor stop judges only boards that are not copied from another board.
3. The band form refuses a ceiling less than 250 above the floor. Every live band passes: 0 to 250, 0 to 1500 and 1 to 10000 (widths 250, 1500 and 9999).
4. The band form refuses a floor above 1 on QB, RB, WR or TE when more than half of a group of 20 or more in the latest saved values would be at it, on a board that reads that band (lib/beacon/band-check.ts). If the values cannot be read, nothing is saved.
5. The floor stop compares with the rounded floor.
6. The membership notice prints the message beside a bad switch.
7. Power Pulse flags a stored row that is not a group, has a wrong-type section, or fails validation.

Changed or new admin sentences
- "The ceiling must be at least 250 above the floor. In a narrower band, players end up with the same value."
- "Not saved. A floor of {floor} would put most values at the floor in: {format} {position} ({n} of {total}). The nightly run would then save no values at all."
- "The latest values could not be checked, so nothing was saved. Try again."
- "The saved membership settings are not valid. Every box shows what is saved, and a switch whose saved value is not on or off shows off. Fix what is listed here and save. Until then the site may treat memberships as not on sale."
- "The saved settings do not pass the current checks, so this form shows defaults in place of what could not be used. Saving replaces what is stored."

Left for a follow-up
- The nightly job has no ceiling stop. A band 250 or more wide with a ceiling far too low still publishes many players at the ceiling.

Checks: vitest on app/admin, components/admin, lib/beacon, lib/calculate-beacon-values, lib/admin-*, lib/membership and lib/power-pulse: 127 files, 1875 tests passed. tsc clean. eslint clean. Not checked in a browser.
