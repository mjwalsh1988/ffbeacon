"use client";

import { useId } from "react";
import { SlideUpDialog } from "@/components/slide-up-dialog";
import type { AnnounceSettings } from "@/lib/mock-draft/announce-settings";
import type { SpokenKind } from "@/lib/mock-draft/announce-lines";
import { AnnouncerOutlet, useRoomAnnouncer } from "./room-announcer";
import { CELEBRATE_KEY, useStoredSwitch } from "./visuals/use-stored-switch";

/**
 * "Your room settings" (design spec 13.3). Each change is handed to the caller
 * at once. A caller that returns false could not save it.
 */

type RadioKey = "picks" | "clock" | "chat" | "shortcut";

interface Group {
  key: RadioKey;
  legend: string;
  help?: string;
  options: { label: string; value: AnnounceSettings[RadioKey] }[];
}

const ON_OFF = [
  { label: "On", value: true },
  { label: "Off", value: false },
];

const GROUPS: Group[] = [
  {
    key: "picks",
    legend: "Read picks aloud",
    options: [
      { label: "Every pick", value: "all" },
      { label: "Only when my turn is near", value: "before_mine" },
      { label: "Off", value: "off" },
    ],
  },
  { key: "clock", legend: "Time warnings on my turn", options: ON_OFF },
  {
    key: "chat",
    legend: "Read chat aloud",
    options: [
      { label: "All messages", value: "all" },
      { label: "Only when chat is closed", value: "when_closed" },
      { label: "Off", value: "off" },
    ],
  },
  {
    key: "shortcut",
    legend: "Shift and R shortcut",
    help: "Reads the room aloud. The Read the room button always works.",
    options: ON_OFF,
  },
];

/** Lines still waiting under a setting that was just turned off. */
function turnedOff(before: AnnounceSettings, next: AnnounceSettings): SpokenKind[] {
  const kinds: SpokenKind[] = [];
  if (before.picks !== "off" && next.picks === "off") kinds.push("pick", "lost");
  if (before.clock && !next.clock) kinds.push("clock");
  if (before.chat !== "off" && next.chat === "off") kinds.push("chat");
  return kinds;
}

const ROW = "flex min-h-11 items-center gap-3 text-base text-ink";

export function AnnounceSettingsDialog({
  open,
  onClose,
  settings,
  onChange,
}: {
  open: boolean;
  onClose: () => void;
  settings: AnnounceSettings;
  /**
   * The caller must put `next` into `settings` at once, before the server
   * answers, and put the old value back when the save fails. Each change is built
   * from `settings`, so a late update would lose the first of two quick changes.
   * Resolve false, or reject, when it was not saved.
   */
  onChange: (next: AnnounceSettings) => void | Promise<boolean>;
}) {
  const id = useId();
  const announcer = useRoomAnnouncer();
  // Kept in this browser, as it only changes what is drawn.
  const [celebrate, setCelebrate] = useStoredSwitch(CELEBRATE_KEY);

  const save = async (next: AnnounceSettings) => {
    announcer.drop(turnedOff(settings, next));
    let saved: boolean | void;
    try {
      saved = await onChange(next);
    } catch {
      // A dropped connection rejects. It is reported below like any other failure.
      saved = false;
    }
    announcer.polite(saved === false ? "That did not work. Nothing changed." : "Saved.");
  };

  return (
    <SlideUpDialog open={open} onClose={onClose} label="Your room settings" title="Your room settings">
      <AnnouncerOutlet />
      <p className="text-sm text-ink-muted">These change this room for you only.</p>

      {GROUPS.map((group) => (
        <fieldset
          key={group.key}
          className="mt-5 border-t border-line pt-3"
          aria-describedby={group.help ? `${id}-${group.key}` : undefined}
        >
          <legend className="ss-field-label pr-3">{group.legend}</legend>
          {group.help && (
            <p id={`${id}-${group.key}`} className="text-sm text-ink-muted">
              {group.help}
            </p>
          )}
          {group.options.map((option) => (
            <label key={option.label} className={ROW}>
              <input
                type="radio"
                name={`${id}-${group.key}`}
                value={String(option.value)}
                checked={settings[group.key] === option.value}
                onChange={() => void save({ ...settings, [group.key]: option.value })}
                className="h-5 w-5 accent-violet"
              />
              {option.label}
            </label>
          ))}
        </fieldset>
      ))}

      <div className="mt-5 border-t border-line pt-3">
        <label className={ROW}>
          <input
            type="checkbox"
            checked={settings.confirmDraft}
            onChange={(e) => void save({ ...settings, confirmDraft: e.target.checked })}
            aria-describedby={`${id}-confirm`}
            className="h-5 w-5 accent-violet"
          />
          Ask before I draft
        </label>
        <p id={`${id}-confirm`} className="text-sm text-ink-muted">
          Shows one more step, so a slip does not cost you a pick.
        </p>
      </div>

      <div className="mt-5 border-t border-line pt-3">
        <label className={ROW}>
          <input
            type="checkbox"
            checked={celebrate}
            onChange={(e) => setCelebrate(e.target.checked)}
            aria-describedby={`${id}-celebrate`}
            className="h-5 w-5 accent-violet"
          />
          Show pick celebrations
        </label>
        <p id={`${id}-celebrate`} className="text-sm text-ink-muted">
          Shows your pick under the clock, and more when it is a steal. Saved in this browser.
        </p>
      </div>

      <p className="mt-5 border-t border-line pt-3 text-sm text-ink-muted">
        Your turn is always read aloud.
      </p>
    </SlideUpDialog>
  );
}
