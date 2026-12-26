"use client";

/**
 * The Long Shot control panel (plan 21 and 21.1). Every field in the settings
 * document, grouped by what it does, with its clamp range in the help text.
 * Save is validated server-side and the first error is announced in a polite
 * status region. The small one-off forms (regenerate, moderation, settle)
 * live here too, each with its own status region.
 *
 * Every control has a real label, every group is a fieldset with a legend,
 * and every action is a button, so nothing navigates.
 */

import { useId, useState, useTransition } from "react";
import { LONG_SHOT_SETTING_BOUNDS as B } from "@/lib/long-shot/default-settings";
import { TEMPLATE_LABELS } from "@/lib/long-shot/template-labels";
import { TEMPLATE_KEYS, TIERS, TIER_WORDS, type LongShotSettings } from "@/lib/long-shot/types";
import {
  hideUserFromBoards,
  regenerateDate,
  regenerateTomorrow,
  saveLongShotSettingsAction,
  settleNow,
  unhideUser,
  type ActionResult,
} from "./actions";

const inputCls =
  "ss-field mt-1 w-full";
const btnCls =
  "ss-btn ss-btn-outline ss-btn-sm";
const primaryCls =
  "ss-btn ss-btn-lamp";

function Status({ result }: { result: ActionResult | null }) {
  return (
    <p role="status" aria-live="polite" className={`mt-2 text-sm ${result && !result.ok ? "text-signal-danger" : "text-ink-muted"}`}>
      {result ? (result.ok ? (result.message ?? "Done.") : result.error) : ""}
    </p>
  );
}

function NumberField({
  label,
  help,
  value,
  step = 1,
  min,
  max,
  onChange,
}: {
  label: string;
  help: string;
  value: number;
  step?: number | "any";
  min?: number;
  max?: number;
  onChange: (v: number) => void;
}) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium text-ink">
        {label}
      </label>
      <input
        id={id}
        type="number"
        step={step}
        min={min}
        max={max}
        value={Number.isFinite(value) ? value : ""}
        onChange={(e) => onChange(e.target.value === "" ? Number.NaN : Number(e.target.value))}
        aria-describedby={`${id}-help`}
        className={inputCls}
      />
      <p id={`${id}-help`} className="mt-1 text-xs text-ink-subtle">
        {help}
      </p>
    </div>
  );
}

function Toggle({ label, help, checked, onChange }: { label: string; help: string; checked: boolean; onChange: (v: boolean) => void }) {
  const id = useId();
  return (
    <div className="flex items-start gap-3">
      <input
        id={id}
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        aria-describedby={`${id}-help`}
        className="mt-1 h-5 w-5 accent-violet"
      />
      <div>
        <label htmlFor={id} className="text-sm font-medium text-ink">
          {label}
        </label>
        <p id={`${id}-help`} className="text-xs text-ink-subtle">
          {help}
        </p>
      </div>
    </div>
  );
}

export function LongShotSettingsManager({
  initialSettings,
  initialUpdatedAt,
}: {
  initialSettings: LongShotSettings;
  initialUpdatedAt: string | null;
}) {
  const [updatedAt, setUpdatedAt] = useState(initialUpdatedAt);
  const [s, setS] = useState<LongShotSettings>(initialSettings);
  const [result, setResult] = useState<ActionResult | null>(null);
  const [pending, start] = useTransition();
  const set = (fn: (draft: LongShotSettings) => void) =>
    setS((prev) => {
      const next = structuredClone(prev);
      fn(next);
      return next;
    });

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const saved = await saveLongShotSettingsAction(s, updatedAt);
          if (saved.ok) setUpdatedAt(saved.updatedAt);
          setResult(
            saved.ok
              ? { ok: true, message: "Saved. Tomorrow's puzzle uses these settings; today's prompts keep their frozen tiers." }
              : saved,
          );
        });
      }}
      className="space-y-6"
    >
      <fieldset className="space-y-4 border-t border-line-soft pt-4">
        <legend className="px-1 text-sm font-semibold text-ink">Switches</legend>
        <Toggle label="Game on" help="Off shows a paused panel and every route answers 503." checked={s.game_enabled} onChange={(v) => set((d) => void (d.game_enabled = v))} />
        <Toggle label="Film Room on" help="Off hides the Film Room button and refuses Film Room starts." checked={s.film_room_enabled} onChange={(v) => set((d) => void (d.film_room_enabled = v))} />
        <Toggle label="Boards on" help="Off shows 'Boards are paused.' and the boards route answers 503." checked={s.leaderboards.enabled} onChange={(v) => set((d) => void (d.leaderboards.enabled = v))} />
        <Toggle label="Hide admins from the boards" help="Keep on: an admin who opens Today's room has seen answers." checked={s.leaderboards.hide_admin_users} onChange={(v) => set((d) => void (d.leaderboards.hide_admin_users = v))} />
      </fieldset>

      <fieldset className="grid gap-4 sm:grid-cols-2 border-t border-line-soft pt-4">
        <legend className="px-1 text-sm font-semibold text-ink">Clock</legend>
        <NumberField label="Seconds per prompt" help={`${B.timer_seconds.min} to ${B.timer_seconds.max}. Frozen on each attempt when it starts.`} value={s.timer.seconds} min={B.timer_seconds.min} max={B.timer_seconds.max} onChange={(v) => set((d) => void (d.timer.seconds = v))} />
        <NumberField label="Grace seconds" help={`${B.grace_seconds.min} to ${B.grace_seconds.max}. Absorbs network latency; never shown to players.`} value={s.timer.grace_seconds} min={B.grace_seconds.min} max={B.grace_seconds.max} onChange={(v) => set((d) => void (d.timer.grace_seconds = v))} />
      </fieldset>

      <fieldset className="grid gap-4 sm:grid-cols-2 border-t border-line-soft pt-4">
        <legend className="px-1 text-sm font-semibold text-ink">History pool</legend>
        <NumberField
          label="Oldest season asked about"
          help={`${B.history_floor_season.min} to ${B.history_floor_season.max}. The history families never ask about a season before this one. Rosters hold 1920 on; stats hold 1999 on.`}
          value={s.history.floor_season}
          min={B.history_floor_season.min} max={B.history_floor_season.max}
          onChange={(v) => set((d) => void (d.history.floor_season = v))}
        />
      </fieldset>

      <fieldset className="grid gap-4 sm:grid-cols-2 border-t border-line-soft pt-4">
        <legend className="px-1 text-sm font-semibold text-ink">Tiers</legend>
        {(["long_shot", "sleeper", "deep", "field"] as const).map((k) => (
          <NumberField
            key={`band-${k}`}
            label={`${TIER_WORDS[k]} band`}
            help="Absolute roster rate (or prominence) under which an answer is this tier. Strictly increasing from Long Shot to Field; at or over the Field band is Chalk."
            step="any"
            value={s.tiers.bands[k]}
            min={0} max={1}
            onChange={(v) => set((d) => void (d.tiers.bands[k] = v))}
          />
        ))}
        {(["long_shot", "sleeper", "deep", "field"] as const).map((k) => (
          <NumberField
            key={k}
            label={`${TIER_WORDS[k]} spread cutoff`}
            help="Within-set percentile, used only to spread a set whose every answer landed in one band. Strictly increasing from Long Shot to Field."
            step="any"
            value={s.tiers.cutoffs[k]}
            min={0} max={1}
            onChange={(v) => set((d) => void (d.tiers.cutoffs[k] = v))}
          />
        ))}
        {TIERS.map((t) => (
          <NumberField
            key={t}
            label={`${TIER_WORDS[t]} points`}
            help={`${B.tier_points.min} to ${B.tier_points.max}, strictly increasing from Chalk to Long Shot.`}
            value={s.tiers.points[t]}
            min={B.tier_points.min} max={B.tier_points.max}
            onChange={(v) => set((d) => void (d.tiers.points[t] = v))}
          />
        ))}
        <NumberField
          label="Leagues before a roster-rate season counts"
          help={`${B.min_rate_leagues.min} to ${B.min_rate_leagues.max}. Below this, the previous season's rates are used. Keep this at 75 or lower: the nightly count uses recently refreshed leagues and guarantees only that many.`}
          value={s.tiers.min_rate_leagues}
          min={B.min_rate_leagues.min} max={B.min_rate_leagues.max}
          onChange={(v) => set((d) => void (d.tiers.min_rate_leagues = v))}
        />
      </fieldset>

      <fieldset className="grid gap-4 sm:grid-cols-3 border-t border-line-soft pt-4">
        <legend className="px-1 text-sm font-semibold text-ink">Lone Signal bonus</legend>
        <NumberField label="Smallest room" help={`${B.min_room.min} to ${B.min_room.max} finished Hurry-Ups before any bonus is paid.`} value={s.bonus.min_room} min={B.min_room.min} max={B.min_room.max} onChange={(v) => set((d) => void (d.bonus.min_room = v))} />
        <NumberField label="Share under" help="Between 0 and 1. An answer given by less than this share qualifies." step="any" value={s.bonus.lone_share} min={0} max={1} onChange={(v) => set((d) => void (d.bonus.lone_share = v))} />
        <NumberField label="Bonus points" help={`${B.bonus_points.min} to ${B.bonus_points.max} per qualifying answer.`} value={s.bonus.points} min={B.bonus_points.min} max={B.bonus_points.max} onChange={(v) => set((d) => void (d.bonus.points = v))} />
      </fieldset>

      <fieldset className="border-t border-line-soft pt-4">
        <legend className="px-1 text-sm font-semibold text-ink">Prompt families</legend>
        <p className="text-xs text-ink-subtle">
          Answer bounds: minimum {B.min_answers.min} to {B.min_answers.max}, maximum at least the minimum and at most {B.max_answers.max}. A set outside its bounds is redrawn, never truncated.
        </p>
        <div className="mt-3 overflow-x-auto ss-scroll">
          <table className="ss-table w-full min-w-[520px]">
            <caption className="sr-only">Prompt families, on or off, with answer bounds</caption>
            <thead>
              <tr className="text-left text-xs uppercase tracking-wide text-ink-subtle">
                <th scope="col">Family</th>
                <th scope="col">On</th>
                <th scope="col">Min answers</th>
                <th scope="col">Max answers</th>
              </tr>
            </thead>
            <tbody>
              {TEMPLATE_KEYS.map((k) => (
                <tr key={k}>
                  <th scope="row">
                    {TEMPLATE_LABELS[k]}
                  </th>
                  <td>
                    <input
                      type="checkbox"
                      aria-label={`${TEMPLATE_LABELS[k]} on`}
                      checked={s.templates[k].enabled}
                      onChange={(e) => set((d) => void (d.templates[k].enabled = e.target.checked))}
                      className="h-5 w-5 accent-violet"
                    />
                  </td>
                  <td>
                    <input
                      type="number"
                      aria-label={`${TEMPLATE_LABELS[k]} minimum answers`}
                      min={B.min_answers.min}
                      max={B.min_answers.max}
                      value={Number.isFinite(s.templates[k].min_answers) ? s.templates[k].min_answers : ""}
                      onChange={(e) => set((d) => void (d.templates[k].min_answers = e.target.value === "" ? Number.NaN : Number(e.target.value)))}
                      className={inputCls}
                    />
                  </td>
                  <td>
                    <input
                      type="number"
                      aria-label={`${TEMPLATE_LABELS[k]} maximum answers`}
                      min={Math.max(B.max_answers.min, s.templates[k].min_answers || 0)}
                      max={B.max_answers.max}
                      value={Number.isFinite(s.templates[k].max_answers) ? s.templates[k].max_answers : ""}
                      onChange={(e) => set((d) => void (d.templates[k].max_answers = e.target.value === "" ? Number.NaN : Number(e.target.value)))}
                      className={inputCls}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </fieldset>

      <div>
        <button type="submit" disabled={pending} className={primaryCls}>
          {pending ? "Saving" : "Save settings"}
        </button>
        <Status result={result} />
      </div>
    </form>
  );
}

export function RegenerateControls({ tomorrow }: { tomorrow: string }) {
  const [result, setResult] = useState<ActionResult | null>(null);
  const [pending, start] = useTransition();
  const [date, setDate] = useState(tomorrow);
  const id = useId();
  return (
    <div>
      <div className="flex flex-wrap items-end gap-3">
        <button type="button" disabled={pending} className={btnCls} onClick={() => start(async () => setResult(await regenerateTomorrow()))}>
          Regenerate tomorrow
        </button>
        <div>
          <label htmlFor={id} className="block text-sm font-medium text-ink">
            Or a date (YYYY-MM-DD)
          </label>
          <input id={id} value={date} onChange={(e) => setDate(e.target.value)} className={`${inputCls} w-44`} />
        </div>
        <button type="button" disabled={pending} className={btnCls} onClick={() => start(async () => setResult(await regenerateDate(date)))}>
          Regenerate that date
        </button>
      </div>
      <p className="mt-2 text-xs text-ink-subtle">Refused once anyone has started that day in either mode. A regenerate draws a fresh set with the next seed salt.</p>
      <Status result={result} />
    </div>
  );
}

export function ModerationControls({ hidden }: { hidden: Array<{ userId: string; name: string; reason: string | null; hiddenAt: string }> }) {
  const [result, setResult] = useState<ActionResult | null>(null);
  const [pending, start] = useTransition();
  const [userId, setUserId] = useState("");
  const [reason, setReason] = useState("");
  const uid = useId();
  const rid = useId();
  return (
    <div>
      <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
        <div>
          <label htmlFor={uid} className="block text-sm font-medium text-ink">
            User id
          </label>
          <input id={uid} value={userId} onChange={(e) => setUserId(e.target.value)} className={inputCls} />
        </div>
        <div>
          <label htmlFor={rid} className="block text-sm font-medium text-ink">
            Reason (required)
          </label>
          <input id={rid} value={reason} onChange={(e) => setReason(e.target.value)} className={inputCls} />
        </div>
        <button type="button" disabled={pending} className={btnCls} onClick={() => start(async () => setResult(await hideUserFromBoards(userId, reason)))}>
          Hide from boards
        </button>
      </div>
      <Status result={result} />
      {hidden.length === 0 ? (
        <p className="mt-3 text-sm text-ink-muted">Nobody is hidden.</p>
      ) : (
        <ul className="mt-3 divide-y divide-line-soft">
          {hidden.map((h) => (
            <li key={h.userId} className="flex flex-wrap items-center justify-between gap-3 p-3 text-sm">
              <span>
                <span className="font-semibold text-ink">{h.name}</span>
                <span className="ml-2 font-mono text-xs text-ink-subtle">{h.userId}</span>
                <span className="block text-xs text-ink-muted">
                  {h.reason ?? "No reason recorded"}, {h.hiddenAt}
                </span>
              </span>
              <button type="button" disabled={pending} className={btnCls} onClick={() => start(async () => setResult(await unhideUser(h.userId)))}>
                Unhide {h.name}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function SettleControls({ yesterday }: { yesterday: string }) {
  const [result, setResult] = useState<ActionResult | null>(null);
  const [pending, start] = useTransition();
  const [date, setDate] = useState(yesterday);
  const id = useId();
  return (
    <div>
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <label htmlFor={id} className="block text-sm font-medium text-ink">
            Game date (Eastern, yesterday or earlier)
          </label>
          <input id={id} value={date} onChange={(e) => setDate(e.target.value)} className={`${inputCls} w-44`} />
        </div>
        <button type="button" disabled={pending} className={btnCls} onClick={() => start(async () => setResult(await settleNow(date)))}>
          Settle now
        </button>
      </div>
      <p className="mt-2 text-xs text-ink-subtle">Safe to run again; a settled attempt is never paid twice.</p>
      <Status result={result} />
    </div>
  );
}
