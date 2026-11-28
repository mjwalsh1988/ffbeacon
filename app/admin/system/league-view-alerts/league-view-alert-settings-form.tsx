"use client";

/**
 * League view cap alert settings form.
 *
 * Three fields: the refusals-per-hour threshold, the cooldown and the
 * recipient. Every input has a real label tied by id and a hint linked with
 * aria-describedby, the group is a fieldset with a legend, and the save result
 * is announced through a polite live region. Nothing is hidden at any
 * breakpoint.
 */

import { useEffect, useId, useState, useTransition } from "react";
import { RotateCcw } from "lucide-react";
import {
  DEFAULT_LEAGUE_VIEW_ALERT_SETTINGS,
  LEAGUE_VIEW_ALERT_SETTING_BOUNDS as B,
  type LeagueViewAlertSettings,
} from "@/lib/league-view-alert-settings";
import { saveLeagueViewAlertSettingsAction } from "./actions";

const inputCls =
  "mt-1 min-h-11 w-full rounded-card border border-line bg-base px-3 text-sm text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-cyan";

function NumberField({
  label,
  value,
  onChange,
  hint,
  bound,
}: {
  label: string;
  value: number;
  onChange: (n: number) => void;
  hint: string;
  bound: { min: number; max: number };
}) {
  const id = useId();
  const hintId = `${id}-hint`;
  const [text, setText] = useState(String(value));
  const [focused, setFocused] = useState(false);
  useEffect(() => {
    if (!focused) setText(String(value));
  }, [value, focused]);
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium text-ink">
        {label}
      </label>
      <input
        id={id}
        type="number"
        inputMode="numeric"
        step="1"
        min={bound.min}
        max={bound.max}
        value={text}
        aria-describedby={hintId}
        onFocus={() => setFocused(true)}
        onBlur={() => {
          setFocused(false);
          const n = Number(text);
          if (text.trim() !== "" && Number.isFinite(n)) onChange(Math.trunc(n));
          else setText(String(value));
        }}
        onChange={(e) => {
          setText(e.target.value);
          const n = Number(e.target.value);
          if (e.target.value.trim() !== "" && Number.isFinite(n)) onChange(Math.trunc(n));
        }}
        className={inputCls}
      />
      <p id={hintId} className="mt-1 text-xs leading-relaxed text-ink-subtle">
        {hint} Allowed {bound.min} to {bound.max}.
      </p>
    </div>
  );
}

export function LeagueViewAlertSettingsForm({
  initialSettings,
  defaultRecipient,
}: {
  initialSettings: LeagueViewAlertSettings;
  /** The address used when the recipient field is blank. */
  defaultRecipient: string;
}) {
  const [settings, setSettings] = useState<LeagueViewAlertSettings>(initialSettings);
  const [status, setStatus] = useState("");
  const [pending, startTransition] = useTransition();
  const recipientId = useId();
  const recipientHintId = `${recipientId}-hint`;

  const save = () => {
    setStatus("");
    startTransition(async () => {
      const result = await saveLeagueViewAlertSettingsAction(settings);
      setStatus(
        result.ok
          ? "Saved. The next check, at most 15 minutes away, uses these values."
          : `Could not save. ${result.error}`,
      );
    });
  };

  return (
    <form
      className="space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <fieldset className="rounded-modal border border-line bg-surface/40 p-4 sm:p-5">
        <legend className="px-1 text-sm font-semibold tracking-tight text-ink">
          When to email
        </legend>
        <p className="mt-1 text-sm leading-relaxed text-ink-muted">
          Each cap is counted on its own, and signed-in and signed-out readers are counted
          separately.
        </p>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <NumberField
            label="Refusals per hour"
            value={settings.refusalsPerHourThreshold}
            onChange={(v) => setSettings((s) => ({ ...s, refusalsPerHourThreshold: v }))}
            hint="An email goes out when one cap has refused this many league page loads in the last 60 minutes."
            bound={B.refusalsPerHourThreshold}
          />
          <NumberField
            label="Cooldown, hours"
            value={settings.cooldownHours}
            onChange={(v) => setSettings((s) => ({ ...s, cooldownHours: v }))}
            hint="After an email, the same cap sends no other email for this long."
            bound={B.cooldownHours}
          />
          <div className="sm:col-span-2">
            <label htmlFor={recipientId} className="block text-sm font-medium text-ink">
              Recipient email address
            </label>
            <input
              id={recipientId}
              type="email"
              inputMode="email"
              autoComplete="off"
              spellCheck={false}
              maxLength={254}
              value={settings.recipient}
              aria-describedby={recipientHintId}
              onChange={(e) => setSettings((s) => ({ ...s, recipient: e.target.value }))}
              className={inputCls}
            />
            <p id={recipientHintId} className="mt-1 text-xs leading-relaxed text-ink-subtle">
              One address. Leave it blank to send to {defaultRecipient}, the address the schedule
              health emails use.
            </p>
          </div>
        </div>
      </fieldset>

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={pending}
          className="inline-flex min-h-11 items-center rounded-card bg-beacon px-5 py-2.5 text-sm font-semibold text-black transition-opacity hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-cyan disabled:opacity-60"
        >
          {pending ? "Saving..." : "Save settings"}
        </button>
        <button
          type="button"
          onClick={() => {
            setSettings(DEFAULT_LEAGUE_VIEW_ALERT_SETTINGS);
            setStatus("Reset to the defaults. Not saved yet.");
          }}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-card border border-line px-4 py-2.5 text-sm font-medium text-ink-muted transition-colors hover:border-line-accent hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-cyan"
        >
          <RotateCcw aria-hidden="true" className="h-4 w-4" />
          Reset to defaults
        </button>
        <p role="status" aria-live="polite" className="text-sm text-ink-muted">
          {status}
        </p>
      </div>
    </form>
  );
}
