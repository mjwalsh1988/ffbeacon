"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { unstable_rethrow } from "next/navigation";
import { AdminSwitch, useAdminAnnouncer } from "@/components/admin/admin-controls";
import { formatEastern } from "@/lib/datetime";
import { CPU_MODES } from "@/lib/mock-draft/cpu-modes";
import {
  CPU_WEIGHT_RULES,
  DEFAULT_CPU_WEIGHTS,
  readWeight,
  SHARED_GROUPS,
  withWeight,
  type RoomCpuWeights,
  type WeightRule,
} from "@/lib/mock-draft/cpu-weights";
import {
  NUMBER_RULES,
  ROOKIE_YEAR_MAX,
  ROOKIE_YEAR_MESSAGE,
  ROOKIE_YEAR_MIN,
  type MockDraftSettings,
  type MockDraftSettingsPatch,
  type SettingsError,
} from "@/lib/mock-draft/settings-rules";
import { saveMockDraftSettings } from "./actions";
import { ModeNumbers } from "./mode-numbers";
import { BLOCKED_WORDS_HEADING_ID, BLOCKED_WORDS_ID, BlockedWordsForm } from "./blocked-words-form";
import { SaveResult, type SaveOutcome } from "./save-result";
import { settingFieldId, SettingsNumberField } from "./settings-number-field";

const NOT_SENT = "Check your connection and try again. If it keeps happening, reload the page.";
const YEAR_ID = settingFieldId("rookieClassYear");
const ODDS_ERROR_ID = settingFieldId("topPickOdds-error");

/** The id of the box a refused value belongs to. The three chances share one error. */
function errorFieldId(path: string): string {
  if (path === "blockedWords") return BLOCKED_WORDS_ID;
  const field = path.replace("cpuWeights.", "");
  return settingFieldId(field === "topPickOdds" ? "topPickOdds.0" : field);
}

/** The links at the top, in page order. */
const SECTIONS = [
  ["mock-section-feature", "Feature"],
  ["mock-section-limits", "Limits"],
  ["mock-section-picks", "Computer picks"],
  ["mock-section-modes", "Computer team modes"],
  ["mock-section-injury", "Injury flags"],
  ["mock-section-rookies", "Rookie class"],
  [BLOCKED_WORDS_HEADING_ID, "Blocked words"],
] as const;

/** The title sits beside its fields on a wide screen, and over them on a narrow one. */
function Section({ id, title, blurb, children }: { id: string; title: string; blurb?: string; children: React.ReactNode }) {
  return (
    <fieldset className="border-t border-line pt-6">
      <legend className="float-left w-full xl:w-56">
        <h2 id={id} tabIndex={-1} className="ss-display scroll-mt-20 text-[28px] sm:text-[32px]">
          {title}
        </h2>
      </legend>
      <div className="clear-both pt-4 xl:clear-none xl:ml-64 xl:pt-0">
        {blurb && <p className="mb-4 max-w-2xl text-sm text-ink-muted">{blurb}</p>}
        {children}
      </div>
    </fieldset>
  );
}

export function MockDraftSettingsManager({
  initialSettings,
  lastUpdated,
}: {
  initialSettings: MockDraftSettings;
  lastUpdated: string | null;
}) {
  const [settings, setSettings] = useState(initialSettings);
  const [year, setYear] = useState(String(initialSettings.rookieClassYear ?? ""));
  const [words, setWords] = useState(initialSettings.blockedWords.join("\n"));
  const [updatedAt, setUpdatedAt] = useState(lastUpdated);
  /** What is stored, apart from the edits on screen. The warning goes by this. */
  const [stored, setStored] = useState(initialSettings);
  const [errors, setErrors] = useState<SettingsError[]>([]);
  const [result, setResult] = useState<(SaveOutcome & { form: "settings" | "words" }) | null>(null);
  const yearBox = useRef<HTMLInputElement>(null);
  const [pending, startTransition] = useTransition();
  const { announce, region } = useAdminAnnouncer();

  // Focus goes to the first value the server refused.
  useEffect(() => {
    const path = errors[0]?.path;
    if (path) document.getElementById(errorFieldId(path))?.focus();
  }, [errors]);

  const errorFor = (path: string) => errors.find((e) => e.path === path)?.message;

  /**
   * A refused value with a box of its own takes focus, which reads its error, so
   * the announcement stays short. Otherwise the reason itself is announced.
   */
  function fail(form: "settings" | "words", what: string, reason: string, refused: SettingsError[]) {
    const path = refused[0]?.path;
    const hasField = Boolean(path && document.getElementById(errorFieldId(path)));
    setErrors(refused);
    setResult({ form, ok: false, text: `${what} ${reason}` });
    announce(`${what} ${hasField ? "Try again." : reason}`);
  }

  function save(
    form: "settings" | "words",
    patch: MockDraftSettingsPatch,
    done: (saved: MockDraftSettings) => string,
    failed: string,
  ) {
    if (pending) return;
    setResult(null);
    setErrors([]);
    startTransition(async () => {
      let res: Awaited<ReturnType<typeof saveMockDraftSettings>>;
      try {
        res = await saveMockDraftSettings(patch, updatedAt);
      } catch (err) {
        // requireAdmin redirects by rejecting; let that one through.
        unstable_rethrow(err);
        res = { ok: false, error: NOT_SENT, errors: [] };
      }
      if (res.ok) {
        setUpdatedAt(res.updatedAt);
        setStored(res.settings);
        const text = done(res.settings);
        setResult({ form, ok: true, text });
        announce(text);
      } else fail(form, failed, res.error, res.errors);
    });
  }

  function saveSettings() {
    // A number box holding text it cannot read reports an empty value, which
    // would clear the override without a word.
    if (yearBox.current?.validity.badInput) {
      if (!pending) {
        fail("settings", "Settings were not saved.", ROOKIE_YEAR_MESSAGE, [
          { path: "rookieClassYear", message: ROOKIE_YEAR_MESSAGE },
        ]);
      }
      return;
    }
    const { feature, limits, chat, injury, retention, weights } = settings;
    save(
      "settings",
      {
        feature,
        limits,
        chat,
        injury,
        retention,
        cpuWeights: weights,
        rookieClassYear: year.trim() === "" ? null : Number(year),
      },
      () => "Settings saved.",
      "Settings were not saved.",
    );
  }

  function saveWords() {
    save(
      "words",
      { blockedWords: words.split("\n") },
      (saved) => {
        setWords(saved.blockedWords.join("\n"));
        const count = saved.blockedWords.length;
        return `Saved. ${count} ${count === 1 ? "word is" : "words are"} blocked.`;
      },
      "Words were not saved.",
    );
  }

  const numberFields = (keys: string[]) => (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      {keys.map((path) => {
        const rule = NUMBER_RULES.find((r) => `${r.group}.${r.key}` === path)!;
        const values = settings[rule.group] as unknown as Record<string, number>;
        return (
          <SettingsNumberField
            key={path}
            path={path}
            label={rule.label}
            help={rule.help}
            min={rule.min}
            max={rule.max}
            whole
            value={values[rule.key]}
            error={errorFor(path)}
            onChange={(n) =>
              setSettings((s) => ({ ...s, [rule.group]: { ...s[rule.group], [rule.key]: n } }))
            }
          />
        );
      })}
    </div>
  );

  const weightField = (r: WeightRule) => (
    <SettingsNumberField
      key={r.path}
      path={r.path}
      label={r.label}
      help={r.help}
      min={r.min}
      max={r.max}
      whole={r.whole === true}
      value={readWeight(settings.weights, r.path)}
      error={errorFor(`cpuWeights.${r.path}`)}
      groupErrorId={
        r.path.startsWith("topPickOdds.") && errorFor("cpuWeights.topPickOdds") ? ODDS_ERROR_ID : undefined
      }
      onChange={(n) => setSettings((s) => ({ ...s, weights: withWeight(s.weights, r.path, n) }))}
    />
  );

  const sharedGroups = () =>
    SHARED_GROUPS.map((group) => (
      <fieldset key={group.id} className="mt-6">
        <legend className="float-left w-full">
          <h3 className="text-base font-bold text-ink">{group.title}</h3>
        </legend>
        <div className="clear-both grid grid-cols-1 gap-4 pt-3 sm:grid-cols-2">
          {group.id === "odds" && errorFor("cpuWeights.topPickOdds") && (
            <p id={ODDS_ERROR_ID} className="text-sm font-bold text-flare-ink sm:col-span-2">
              {errorFor("cpuWeights.topPickOdds")}
            </p>
          )}
          {CPU_WEIGHT_RULES.filter((r) => r.group === group.id).map(weightField)}
        </div>
      </fieldset>
    ));

  return (
    <div className="mt-8 space-y-8">
      {region}
      <p className="text-sm text-ink-muted">
        {updatedAt ? `Last saved ${formatEastern(updatedAt)}.` : "Never saved."}
      </p>
      <nav aria-label="On this page">
        <ul role="list" className="flex flex-wrap gap-2">
          {SECTIONS.map(([id, title]) => (
            <li key={id}>
              <a href={`#${id}`} className="ss-btn ss-btn-outline ss-btn-sm">
                {title}
              </a>
            </li>
          ))}
        </ul>
      </nav>
      {stored.feature.enabled && stored.blockedWords.length === 0 && (
        <p role="alert" className="max-w-2xl font-bold text-flare-ink">
          No words are blocked. While mock drafts are on, any word can be used in chat, team names,
          room names and public draft cards. Add words under Blocked words below.
        </p>
      )}

      <form
        noValidate
        className="space-y-8"
        onSubmit={(e) => {
          e.preventDefault();
          saveSettings();
        }}
      >
        <Section id="mock-section-feature" title="Feature" blurb="While off, nobody can open or join a mock draft.">
          <div className="flex min-h-11 items-center gap-3">
            <AdminSwitch
              label="Mock drafts"
              checked={settings.feature.enabled}
              onChange={(enabled) => setSettings((s) => ({ ...s, feature: { enabled } }))}
            />
            <span className="text-sm text-ink">Mock drafts</span>
          </div>
        </Section>

        <Section id="mock-section-limits" title="Limits">
          {numberFields([
            "limits.openRoomsPerMember",
            "limits.lobbyIdleHours",
            "retention.pausedRoomHours",
            "retention.unusedRoomHours",
            "chat.messagesPerMember",
            "chat.messagesPerRoom",
            "chat.windowSeconds",
            "chat.chatAfterFinishMinutes",
            "retention.chatDays",
          ])}
        </Section>

        <Section id="mock-section-picks" title="Computer picks" blurb="The numbers the computer uses to choose a player.">
          <button
            type="button"
            className="ss-btn ss-btn-outline ss-btn-sm min-h-11"
            onClick={() => {
              setSettings((s) => ({ ...s, weights: structuredClone(DEFAULT_CPU_WEIGHTS) as RoomCpuWeights }));
              announce("Computer pick and mode numbers are back to standard. Save settings to keep them.");
            }}
          >
            Set computer numbers back to standard
          </button>
          {sharedGroups()}
        </Section>

        <Section
          id="mock-section-modes"
          title="Computer team modes"
          blurb="Each mode has its own numbers. Open a mode to change them. A change reaches rooms that start after you save."
        >
          {CPU_MODES.map((mode) => (
            <ModeNumbers
              key={mode.slug}
              title={mode.label}
              note={mode.adminNote}
              rules={CPU_WEIGHT_RULES.filter((r) => r.group === `modes.${mode.slug}`)}
              hasError={errors.some((e) => e.path.startsWith(`cpuWeights.modes.${mode.slug}.`))}
              renderField={weightField}
            />
          ))}
        </Section>

        <Section
          id="mock-section-injury"
          title="Injury flags"
          blurb="The flags are worked out once a day, so a change shows after the next daily update."
        >
          {numberFields(["injury.minGamesPerSeason", "injury.repeatSeasons", "injury.highRiskGames"])}
        </Section>

        <Section id="mock-section-rookies" title="Rookie class">
          <label htmlFor={YEAR_ID} className="block text-sm font-medium text-ink">
            Rookie class year
          </label>
          <input
            ref={yearBox}
            id={YEAR_ID}
            type="number"
            inputMode="numeric"
            step={1}
            min={ROOKIE_YEAR_MIN}
            max={ROOKIE_YEAR_MAX}
            value={year}
            onChange={(e) => setYear(e.target.value)}
            aria-invalid={errorFor("rookieClassYear") ? true : undefined}
            aria-describedby={errorFor("rookieClassYear") ? `${YEAR_ID}-error ${YEAR_ID}-help` : `${YEAR_ID}-help`}
            className="ss-field mt-1 min-h-11 w-full max-w-xs"
          />
          {errorFor("rookieClassYear") && (
            <p id={`${YEAR_ID}-error`} className="mt-1 text-sm font-bold text-flare-ink">
              {errorFor("rookieClassYear")}
            </p>
          )}
          <p id={`${YEAR_ID}-help`} className="mt-1 text-xs text-ink-subtle">
            Leave empty to use the calendar. From {ROOKIE_YEAR_MIN} to {ROOKIE_YEAR_MAX}.
          </p>
        </Section>

        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" aria-disabled={pending} className="ss-btn ss-btn-sm min-h-11">
            Save settings
          </button>
          <SaveResult outcome={result?.form === "settings" ? result : null} />
        </div>
      </form>

      <BlockedWordsForm
        text={words}
        onChange={setWords}
        onSave={saveWords}
        pending={pending}
        error={errorFor("blockedWords")}
        outcome={result?.form === "words" ? result : null}
      />
    </div>
  );
}
