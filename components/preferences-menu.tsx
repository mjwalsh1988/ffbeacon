"use client";

import { useEffect, useId, useRef, useState } from "react";
import type { FormatLike } from "@/lib/format-fallback";
import { useValueChoices } from "@/components/use-value-choices";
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
/** Read after hydration: the server never renders a different name. */
function useLeagueFormat(): { inLeague: boolean; leagueFormat: string | null } {
  const [state, setState] = useState<{ inLeague: boolean; leagueFormat: string | null }>({
    inLeague: false,
    leagueFormat: null,
  });

  // Set up once. A client navigation keeps this mounted and always changes the
  // page body, so the observer reads again; an unchanged answer is not stored
  // again. Running this after every render let a stored answer start the
  // effect again, which React reported as a maximum update depth error.
  useEffect(() => {
    if (typeof document === "undefined" || typeof MutationObserver === "undefined") return;
    const read = () => {
      const inLeague = /^\/leagues\/[^/]+/.test(window.location.pathname);
      const leagueFormat = inLeague
        ? (document.querySelector("[data-league-format]")?.getAttribute("data-league-format") ??
          null)
        : null;
      setState((prev) =>
        prev.inLeague === inLeague && prev.leagueFormat === leagueFormat
          ? prev
          : { inLeague, leagueFormat },
      );
    };
    read();
    // The league's masthead can stream in after the header.
    const observer = new MutationObserver(read);
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["data-league-format"],
    });
    return () => observer.disconnect();
  }, []);

  return state;
}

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

  const {
    savedFormatSlug,
    savedSourceSlug,
    formatSlug,
    sourceSlug,
    sourceFormats,
    keepFormat,
    keepSource,
  } = useValueChoices({
    formats,
    initialFormatSlug,
    sources,
    initialSourceSlug,
    supportedFormatSlugs,
  });

  // A league page keeps the league's own format whatever is saved, so the
  // button names that one and the panel says where the saved choice applies.
  const { inLeague, leagueFormat } = useLeagueFormat();
  const savedFormatName =
    formats.find((f) => f.slug === formatSlug)?.display_name ??
    formats.find((f) => f.is_default)?.display_name ??
    formats[0]?.display_name ??
    "";
  const formatName = inLeague ? (leagueFormat ?? "This league's own") : savedFormatName;
  const sourceName =
    sources.find((s) => s.slug === sourceSlug)?.display_name ??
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
        data-settings-opener="panel"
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
          aria-describedby={inLeague ? `${headingId}-league` : undefined}
          className={`absolute z-50 border border-line bg-ground p-6 text-ink ${
            isPhone ? "inset-x-0 top-full mt-1" : "left-0 top-full mt-1 w-72"
          }`}
        >
          <h2 id={headingId} className="ss-label mb-3 font-semibold text-accent">
            Value settings
          </h2>

          <div className="space-y-6">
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
                initialSlug={savedSourceSlug}
                currentFormatSlug={formatSlug}
                allFormats={allFormats}
                onSaved={keepSource}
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
              {inLeague ? (
                <p id={`${headingId}-league`} className="mb-1.5 text-xs text-ink-muted">
                  This league uses its own format, {formatName}. Your choice here,{" "}
                  {savedFormatName}, is for the rest of the site.
                </p>
              ) : null}
              <FormatToggle
                options={formats}
                initialSlug={savedFormatSlug}
                supportedFormatSlugs={sourceFormats}
                onSaved={keepFormat}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
