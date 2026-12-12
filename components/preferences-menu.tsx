"use client";

import { useEffect, useId, useRef, useState } from "react";
import type { FormatLike } from "@/lib/format-fallback";
import { FormatToggle, type FormatOption } from "@/components/format-toggle";
import { SourceToggle, type SourceOption } from "@/components/source-toggle";
import {
  InfoTooltip,
  SOURCE_INFO_TOOLTIP,
  FORMAT_INFO_TOOLTIP,
} from "@/components/info-tooltip";

/**
 * The popover that houses the data-source and league-format toggles. It has two
 * faces and one panel:
 *
 *   - "strip" (the masthead strip, lg and up): "Format: <name>" and
 *     "Values: <source>" as one underlined accent trigger.
 *   - "phone" (the compact header, below lg): one ss-label line with the format
 *     and "<source> values", and a "Change" control.
 *
 * The two controls inside are the exact same SourceToggle / FormatToggle used
 * everywhere else, so selection behavior, the format-fallback warnings, and the
 * screen-reader announcements are unchanged; they are just relocated. The
 * navigation drawer carries the same two controls as well.
 */
export function PreferencesMenu({
  formats,
  initialFormatSlug,
  sources,
  initialSourceSlug,
  allFormats,
  supportedFormatSlugs,
  variant = "strip",
}: {
  formats: FormatOption[];
  initialFormatSlug: string | null;
  sources: SourceOption[];
  initialSourceSlug: string | null;
  allFormats: FormatLike[];
  supportedFormatSlugs: string[] | null;
  variant?: "strip" | "phone";
}) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const headingId = useId();

  const formatName =
    formats.find((f) => f.slug === initialFormatSlug)?.display_name ??
    formats.find((f) => f.is_default)?.display_name ??
    formats[0]?.display_name ??
    "";
  const sourceName =
    sources.find((s) => s.slug === initialSourceSlug)?.display_name ??
    sources[0]?.display_name ??
    "";

  // Close on Escape and on outside pointerdown. The inner toggle menus live
  // inside this panel's DOM subtree, so interacting with them counts as
  // "inside" and never closes the popover; their own Escape handlers stop
  // propagation while open, so Escape closes the toggle menu first and this
  // popover only once no toggle menu is open.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    const onPointer = (e: PointerEvent) => {
      if (
        !triggerRef.current?.contains(e.target as Node) &&
        !panelRef.current?.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, [open]);

  const isPhone = variant === "phone";
  const settingsName = "Data source and league format settings";

  return (
    <div className={isPhone ? "relative flex items-center justify-between gap-3" : "relative"}>
      {isPhone && (
        <span className="ss-label min-w-0 truncate">
          {formatName} / {sourceName} values
        </span>
      )}
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={
          isPhone
            ? `Change. ${settingsName}`
            : `Format: ${formatName}. Values: ${sourceName}. ${settingsName}`
        }
        title="Source and format settings"
        onClick={() => setOpen((prev) => !prev)}
        className={
          isPhone
            ? "ss-label inline-flex min-h-[44px] shrink-0 items-center px-1 font-bold text-accent underline underline-offset-2"
            : "inline-flex min-h-[44px] items-center gap-4 ss-label"
        }
      >
        {isPhone ? (
          "Change"
        ) : (
          <>
            <span>
              Format: <span className="text-accent underline underline-offset-2">{formatName}</span>
            </span>
            <span>
              Values: <span className="text-accent underline underline-offset-2">{sourceName}</span>
            </span>
          </>
        )}
      </button>

      {open && (
        <div
          ref={panelRef}
          role="dialog"
          aria-labelledby={headingId}
          className={`absolute z-50 border-2 border-line bg-ground p-4 text-ink ${
            isPhone ? "inset-x-0 top-full mt-1" : "left-0 top-full mt-1 w-72"
          }`}
        >
          <h2 id={headingId} className="ss-label mb-3 font-semibold text-accent">
            Value settings
          </h2>

          <div className="space-y-4">
            <div>
              <div className="mb-1.5 flex items-center gap-1.5">
                <p className="ss-label font-semibold">Data source</p>
                <InfoTooltip
                  content={SOURCE_INFO_TOOLTIP}
                  placement="below"
                  align="start"
                />
              </div>
              <SourceToggle
                options={sources}
                initialSlug={initialSourceSlug}
                currentFormatSlug={initialFormatSlug}
                allFormats={allFormats}
              />
            </div>

            <div>
              <div className="mb-1.5 flex items-center gap-1.5">
                <p className="ss-label font-semibold">League format</p>
                <InfoTooltip
                  content={FORMAT_INFO_TOOLTIP}
                  placement="below"
                  align="start"
                />
              </div>
              <FormatToggle
                options={formats}
                initialSlug={initialFormatSlug}
                supportedFormatSlugs={supportedFormatSlugs}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
