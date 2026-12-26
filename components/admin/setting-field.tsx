"use client";

import { useId, useRef, useState, useTransition } from "react";
import { updateBeaconSetting } from "@/app/admin/beacon/actions";
import { answerOr, LOST_SAVE } from "@/lib/lost-connection";

export type SettingRow = {
  key: string;
  value: unknown;
  value_type: "number" | "boolean" | "string";
  category: string;
  label: string;
  description: string | null;
};

type SaveAction = (key: string, raw: string) => Promise<{ ok: true } | { ok: false; error: string }>;

/**
 * One admin-editable beacon_settings row (number / boolean / string).
 * By default it saves via updateBeaconSetting; pass `action` to route the save
 * through a different audited server action (e.g. Signal Check settings).
 */
export function SettingField({
  setting,
  options,
  action,
}: {
  setting: SettingRow;
  options?: string[];
  action?: SaveAction;
}) {
  const id = useId();
  const initial = String(setting.value ?? "");
  const [value, setValue] = useState(initial);
  const [pending, startTransition] = useTransition();
  const [status, setStatus] = useState<string | null>(null);
  const dirty = value !== initial;
  const numberRef = useRef<HTMLInputElement>(null);
  const [refused, setRefused] = useState(false);
  const invalid = refused && value.trim() === "";
  const errorId = `${id}-error`;
  // Long free-text values (prompts especially) get a multi-line textarea so the
  // full template is visible and editable, never truncated in a single-line box.
  const isLongText =
    setting.value_type === "string" &&
    !options &&
    (setting.key.includes("prompt") || initial.length > 60);

  const save = () => {
    if (setting.value_type === "number" && value.trim() === "") {
      setStatus("Enter a number.");
      setRefused(true);
      // Reads the box, its label and the message, on every press.
      numberRef.current?.focus();
      return;
    }
    setRefused(false);
    startTransition(async () => {
      setStatus(null);
      const res = await answerOr(
        () => (action ?? updateBeaconSetting)(setting.key, value),
        LOST_SAVE,
      );
      setStatus(res.ok ? "Saved." : `Failed: ${res.error}`);
    });
  };

  return (
    <div className={`ss-rule-section pt-4${isLongText ? " sm:col-span-2" : ""}`}>
      <label htmlFor={id} className="ss-field-label">
        {setting.label}
      </label>
      {setting.description && (
        <p id={`${id}-desc`} className="mt-1 text-sm text-ink-muted">
          {setting.description}
        </p>
      )}
      <div className={`mt-3 ${isLongText ? "flex flex-col gap-2" : "flex items-center gap-2"}`}>
        {isLongText ? (
          <textarea
            id={id}
            rows={8}
            aria-describedby={setting.description ? `${id}-desc` : undefined}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            className="ss-field w-full font-mono leading-relaxed"
          />
        ) : setting.value_type === "boolean" ? (
          <select
            id={id}
            aria-describedby={setting.description ? `${id}-desc` : undefined}
            value={value === "true" ? "true" : "false"}
            onChange={(e) => setValue(e.target.value)}
            className="ss-field w-auto"
          >
            <option value="true">On</option>
            <option value="false">Off</option>
          </select>
        ) : options ? (
          <select
            id={id}
            aria-describedby={setting.description ? `${id}-desc` : undefined}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            className="ss-field w-auto"
          >
            {options.map((o) => (
              <option key={o} value={o}>
                {o}
              </option>
            ))}
          </select>
        ) : (
          <input
            ref={numberRef}
            id={id}
            type={setting.value_type === "number" ? "number" : "text"}
            step="any"
            aria-describedby={
              [setting.description && `${id}-desc`, invalid && errorId].filter(Boolean).join(" ") ||
              undefined
            }
            aria-invalid={invalid || undefined}
            value={value}
            onChange={(e) => {
              setValue(e.target.value);
              if (refused) setStatus(null);
              setRefused(false);
            }}
            className="ss-field w-40"
          />
        )}
        <div className={isLongText ? "flex items-center gap-2" : "contents"}>
          <button
            type="button"
            disabled={pending || !dirty}
            onClick={save}
            className="ss-btn ss-btn-outline ss-btn-sm"
          >
            {pending ? "Saving..." : "Save"}
          </button>
          <span id={errorId} aria-live="polite" className="text-sm text-ink-muted">
            {status}
          </span>
        </div>
      </div>
    </div>
  );
}
