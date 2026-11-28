/**
 * Settings for the league view cap alert (migration 0381), and their checks.
 *
 * Pure, with no server imports, so the admin form and the tests can read the
 * defaults and bounds. Loading and saving live in ./league-view-alert-store.
 *
 * An empty recipient means "the address the schedule health emails go to",
 * resolved in lib/email/league-view-alert-emails.ts. It is stored empty on
 * purpose, so changing that shared address later moves this alert with it.
 */

export type LeagueViewAlertSettings = {
  /** Refusals of one cap in 60 minutes at which an alert is sent. */
  refusalsPerHourThreshold: number;
  /** Hours before the same cap can alert again. */
  cooldownHours: number;
  /** Where the alert goes. Empty means the schedule health address. */
  recipient: string;
};

export const DEFAULT_LEAGUE_VIEW_ALERT_SETTINGS: LeagueViewAlertSettings = {
  refusalsPerHourThreshold: 25,
  cooldownHours: 6,
  recipient: "",
};

export const LEAGUE_VIEW_ALERT_SETTING_BOUNDS = {
  refusalsPerHourThreshold: { min: 1, max: 100_000 },
  cooldownHours: { min: 1, max: 168 },
} as const;

const RECIPIENT_MAX_LENGTH = 254;
const EMAIL_SHAPE = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/;

function isWholeNumberIn(value: unknown, bound: { min: number; max: number }): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= bound.min &&
    value <= bound.max
  );
}

/** True for an empty string or one plain address. Never a list. */
export function isValidAlertRecipient(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  if (trimmed === "") return true;
  return trimmed.length <= RECIPIENT_MAX_LENGTH && EMAIL_SHAPE.test(trimmed);
}

/**
 * Read a stored row leniently: every key that is missing or out of bounds
 * falls back to its default, so a damaged row never stops the alert.
 */
export function mergeLeagueViewAlertSettings(raw: unknown): LeagueViewAlertSettings {
  const d = DEFAULT_LEAGUE_VIEW_ALERT_SETTINGS;
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) return { ...d };
  const o = raw as Record<string, unknown>;
  const B = LEAGUE_VIEW_ALERT_SETTING_BOUNDS;
  return {
    refusalsPerHourThreshold: isWholeNumberIn(o.refusalsPerHourThreshold, B.refusalsPerHourThreshold)
      ? o.refusalsPerHourThreshold
      : d.refusalsPerHourThreshold,
    cooldownHours: isWholeNumberIn(o.cooldownHours, B.cooldownHours)
      ? o.cooldownHours
      : d.cooldownHours,
    recipient: isValidAlertRecipient(o.recipient) ? o.recipient.trim() : d.recipient,
  };
}

export type LeagueViewAlertSettingsValidation =
  | { ok: true; settings: LeagueViewAlertSettings }
  | { ok: false; error: string };

/** Check what the admin form sent, strictly. Nothing is silently corrected. */
export function validateLeagueViewAlertSettings(raw: unknown): LeagueViewAlertSettingsValidation {
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, error: "The settings were not readable." };
  }
  const o = raw as Record<string, unknown>;
  const B = LEAGUE_VIEW_ALERT_SETTING_BOUNDS;
  if (!isWholeNumberIn(o.refusalsPerHourThreshold, B.refusalsPerHourThreshold)) {
    return {
      ok: false,
      error: `Refusals per hour must be a whole number from ${B.refusalsPerHourThreshold.min} to ${B.refusalsPerHourThreshold.max}.`,
    };
  }
  if (!isWholeNumberIn(o.cooldownHours, B.cooldownHours)) {
    return {
      ok: false,
      error: `Cooldown must be a whole number of hours from ${B.cooldownHours.min} to ${B.cooldownHours.max}.`,
    };
  }
  if (!isValidAlertRecipient(o.recipient)) {
    return {
      ok: false,
      error: "Recipient must be one email address, or blank to use the schedule health address.",
    };
  }
  return {
    ok: true,
    settings: {
      refusalsPerHourThreshold: o.refusalsPerHourThreshold,
      cooldownHours: o.cooldownHours,
      recipient: o.recipient.trim(),
    },
  };
}
