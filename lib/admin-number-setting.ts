/**
 * Check a number typed into an admin beacon_settings box. Number("") and
 * Number(" ") are both 0, so a blank box has to be refused before coercion.
 *
 * A key with no range here accepts any number that is not blank. The ranges are
 * deliberately wide: they stop a value that would break a job, not a tuning
 * choice.
 */

type Range = { min: number; max: number; whole?: boolean };

const whole = (min: number, max: number): Range => ({ min, max, whole: true });
const any = (min: number, max: number): Range => ({ min, max });

export const NUMBER_SETTING_RANGES: Record<string, Range> = {
  // FF Beacon value engine
  factor_min: any(0.1, 1),
  factor_max: any(1, 5),
  pick_value_multiplier: any(0.1, 3),
  min_players_for_quantile: whole(2, 1000),
  ai_adjustment_bound: any(0, 1),
  ai_max_calls: whole(0, 1000),
  ai_min_mover: any(0, 10),
  ai_min_spread: any(0, 10),
  tep_min_base_pts: any(0, 1000),
  tep_value_cap: any(0, 1),
  tep_value_sensitivity: any(0, 5),
  stale_after_days_daily: whole(1, 365),
  stale_after_days_weekly: whole(1, 365),
  stale_after_days_default: whole(1, 365),
  // Calibration
  calibration_drift_alert_streak: whole(1, 365),
  calibration_drift_mean_abs: any(0, 10000),
  calibration_drift_player_max: any(0, 10000),
  calibration_drift_pct_250: any(0, 1),
  calibration_drift_min_spearman: any(0, 1),
  calibration_drift_redraft_mean_abs: any(0, 10000),
  calibration_drift_redraft_player_max: any(0, 10000),
  calibration_drift_redraft_pct_250: any(0, 1),
  calibration_drift_redraft_min_spearman: any(0, 1),
  calibration_grid_points: whole(3, 501),
  calibration_max_age_days: whole(1, 3650),
  calibration_min_shared_players: whole(1, 5000),
  calibration_rebuild_days: whole(1, 3650),
  // Beacon Brief
  bb_alert_cooldown_minutes: whole(0, 10080),
  bb_article_jobs_per_run: whole(1, 100),
  bb_backfill_count: whole(0, 100),
  bb_context_threshold: any(0, 10),
  bb_deletion_sweep_interval_minutes: whole(1, 10080),
  bb_deletion_sweep_max_ids: whole(1, 10000),
  bb_deletion_watch_days: whole(0, 365),
  bb_discord_coalesce_minutes: whole(0, 1440),
  bb_discord_edit_window_minutes: whole(0, 1440),
  bb_discord_hold_seconds: whole(0, 3600),
  bb_discord_jobs_per_run: whole(1, 100),
  bb_discord_pace_ms: whole(0, 60000),
  bb_event_key_window_hours: whole(0, 2160),
  bb_followup_lookback_hours: whole(0, 2160),
  bb_match_candidate_limit: whole(0, 50),
  bb_match_similarity_threshold: any(0, 1),
  bb_max_items_per_run: whole(1, 1000),
  bb_max_post_age_minutes: whole(0, 10080),
  bb_merge_block_relevance_tier: whole(0, 10),
  bb_patch_max_age_minutes: whole(0, 10080),
  bb_player_article_cap_per_day: whole(0, 100),
  bb_queue_max_attempts: whole(1, 100),
  bb_relevance_threshold: whole(0, 3),
  bb_research_gate_min_post_chars: whole(0, 10000),
  bb_research_max_searches: whole(0, 20),
  bb_stale_processing_minutes: whole(1, 1440),
  bb_worker_max_runtime_ms: whole(1000, 800000),
  bb_x_probe_interval_minutes: whole(1, 1440),
  // Brief Desk
  bd_min_relays: whole(0, 1000),
  bd_relay_headline_max: whole(40, 1000),
  bd_run_hour_et: whole(0, 23),
  bd_run_weekday: whole(0, 6),
  // Signal Check
  signal_check_autocomplete_min: whole(3, 10),
  signal_check_margin_precision: whole(0, 4),
  signal_check_max_assets_per_side: whole(1, 50),
  signal_check_confidence_high_min: any(0, 100),
  signal_check_confidence_low_max: any(0, 100),
  signal_check_pileon_curve_base: any(0, 1),
  signal_check_pileon_max_penalty: any(0, 100),
  signal_check_pileon_min_assets: whole(1, 50),
  signal_check_pileon_top_k: whole(0, 50),
  signal_check_quality_base_weight: any(0, 1),
  signal_check_quality_display_threshold: any(0, 100),
  signal_check_quality_max_adjustment: any(0, 10000),
  signal_check_quality_min_assets: whole(1, 50),
  signal_check_quality_package_threshold: any(0, 100),
  signal_check_quality_peak_exponent: any(0, 20),
  signal_check_quality_peak_slack: any(1, 3),
  signal_check_quality_peak_weight: any(0, 1),
  signal_check_quality_pool_padding: any(0, 10000),
  signal_check_quality_scale_exponent: any(0, 10),
  signal_check_quality_scale_weight: any(0, 1),
  signal_check_shape_best_share: any(0, 100),
  signal_check_shape_pick_share: any(0, 100),
  signal_check_blowout_threshold: any(0, 1000),
  signal_check_neutral_threshold: any(0, 100),
};

/** Pairs where the first key may not be above the second. */
const PAIRS: Array<{ low: string; high: string; error: string }> = [
  {
    low: "factor_min",
    high: "factor_max",
    error: "The adjustment factor minimum cannot be above the maximum.",
  },
  {
    low: "signal_check_confidence_low_max",
    high: "signal_check_confidence_high_min",
    error: "The low confidence score cannot be above the high confidence score.",
  },
];

export type ParsedNumber = { ok: true; value: number } | { ok: false; error: string };

export function parseNumberSetting(key: string, raw: string): ParsedNumber {
  if (raw.trim() === "") return { ok: false, error: "Enter a number. An empty box is not saved." };
  const value = Number(raw);
  if (!Number.isFinite(value)) return { ok: false, error: "Value must be a number." };
  const range = NUMBER_SETTING_RANGES[key];
  if (
    range &&
    (value < range.min || value > range.max || (range.whole && !Number.isInteger(value)))
  ) {
    const kind = range.whole ? "a whole number" : "a number";
    return { ok: false, error: `Enter ${kind} from ${range.min} to ${range.max}.` };
  }
  return { ok: true, value };
}

/** The other half of a minimum and maximum pair, when this key has one. */
export function pairedSettingKey(key: string): string | null {
  const pair = PAIRS.find((p) => p.low === key || p.high === key);
  if (!pair) return null;
  return pair.low === key ? pair.high : pair.low;
}

/** `other` is the stored value of pairedSettingKey(key). */
export function pairError(key: string, value: number, other: unknown): string | null {
  const pair = PAIRS.find((p) => p.low === key || p.high === key);
  if (!pair || typeof other !== "number") return null;
  const [low, high] = pair.low === key ? [value, other] : [other, value];
  return low > high ? pair.error : null;
}
