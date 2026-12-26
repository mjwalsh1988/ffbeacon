"use client";

import { useSearchParams, usePathname } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { loadLeagueView } from "@/components/league-shell/load-league-view";
import { useFullPageLoad } from "@/components/use-full-page-load";
import { saveSourcePreference, saveFormatPreference } from "@/app/actions/preferences";
import { pickFallbackFormat, type FormatLike } from "@/lib/format-fallback";
import { BeaconValueIcon, BEACON_SOURCE_SLUG } from "@/components/beacon-value-icon";

export type SourceOption = {
  slug: string;
  display_name: string;
  description: string | null;
  // null = supports every active format. Empty array would mean nothing.
  supported_format_slugs: string[] | null;
};

const LOCAL_STORAGE_KEY = "ffbeacon.source";
const FORMAT_LOCAL_STORAGE_KEY = "ffbeacon.format";

export function SourceToggle({
  options,
  initialSlug,
  currentFormatSlug,
  allFormats,
  placement = "below",
  onSaved,
}: {
  options: SourceOption[];
  initialSlug: string | null;
  // Told of a choice saved without loading the page, so it outlives this toggle.
  onSaved?: (slug: string) => void;
  // The user's currently-resolved format. Used to (a) annotate sources that
  // don't support this format with a pre-click warning + tooltip, and
  // (b) trigger a fall-through when the user selects a source that doesn't
  // support it. Sources are NOT filtered out, the user can still pick them
  // and accept the format swap deliberately.
  currentFormatSlug: string | null;
  // Full active format list, used by pickFallbackFormat when a source switch
  // forces a format substitution.
  allFormats: FormatLike[];
  // "below" floats the menu over the page from a trigger that has room around
  // it, which is the header popover. "inline" expands the list in the flow of
  // the page instead, for the mobile drawer: the drawer's footer is a scroll
  // box, and a scroll box clips anything positioned outside it, so a floating
  // menu there was cut off to a few rows no matter which way it opened. An
  // in-flow list cannot be clipped, it just makes its container scroll.
  placement?: "below" | "inline";
}) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [pending, setPending] = useFullPageLoad();
  // Where focus belongs on the new page (see components/fragment-focus.tsx).
  const focusId = placement === "inline" ? "value-settings-drawer" : "value-settings";

  // Show every active source. Sources that don't support the current format
  // render with a pre-click warning indicator + aria-label expansion + visible
  // "(changes format)" note + tooltip describing the format swap that will
  // occur if they pick it. This lets keyboard and screen-reader users hear
  // the consequence before committing, rather than learning about it only
  // from the post-switch banner. The fall-through logic in selectSource()
  // still handles the swap when they choose to proceed.
  const supportsCurrentFormat = (o: SourceOption): boolean => {
    if (!currentFormatSlug) return true;
    if (o.supported_format_slugs === null) return true;
    return o.supported_format_slugs.includes(currentFormatSlug);
  };
  const visibleOptions = options;

  const urlSlug = searchParams.get("source");
  const effectiveSlug =
    urlSlug ?? initialSlug ?? visibleOptions[0]?.slug ?? options[0]?.slug ?? null;

  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [announcement, setAnnouncement] = useState("");
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLUListElement>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  // Stable id for the in-menu helper text. The menu uses aria-labelledby
  // pointing at this so a screen reader hears "Choose which site's values
  // to display" exactly once when the menu opens, instead of needing to
  // bake that hint into every option's aria-label.
  const menuHeadingId = useId();

  useEffect(() => {
    if (!announcement) return;
    // Hold long fallback announcements long enough for a typical screen
    // reader rate (~3 words/sec). 20+ word sentences need ~7 seconds.
    const ms = announcement.includes("will switch") ? 7000 : 1500;
    const t = setTimeout(() => setAnnouncement(""), ms);
    return () => clearTimeout(t);
  }, [announcement]);

  // The effect below keys on this number, not on the option list: a refreshed
  // page hands down a new array, and re-running on it would pull focus back to
  // the selected option.
  const selectedIndex = Math.max(0, visibleOptions.findIndex((o) => o.slug === effectiveSlug));

  useEffect(() => {
    if (!open) return;
    const idx = selectedIndex;
    setActiveIndex(idx);
    const raf = requestAnimationFrame(() => {
      itemRefs.current[idx]?.focus();
      // An in-flow list can open below the fold of whatever is scrolling it
      // (the drawer footer). Bring it into view rather than leaving the reader
      // to work out that there is more list under the edge.
      if (placement === "inline") menuRef.current?.scrollIntoView({ block: "nearest" });
    });

    const onDocClick = (event: MouseEvent) => {
      if (
        !triggerRef.current?.contains(event.target as Node) &&
        !menuRef.current?.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener("mousedown", onDocClick);
    };
  }, [open, selectedIndex, placement]);

  const selectSource = async (slug: string) => {
    setOpen(false);
    triggerRef.current?.focus();
    if (pending) return;
    if (typeof window !== "undefined") {
      window.localStorage.setItem(LOCAL_STORAGE_KEY, slug);
    }
    // The page already shows this choice (a shared link's ?source=, say), so
    // there is nothing to load, but picking it still keeps it as the reader's.
    if (slug === effectiveSlug) {
      const name = options.find((o) => o.slug === slug)?.display_name ?? slug;
      try {
        await saveSourcePreference(slug);
        onSaved?.(slug);
        setAnnouncement(`Saved ${name} as your source.`);
      } catch {
        setAnnouncement("That choice could not be saved. Try again.");
      }
      return;
    }
    // Look up the full option (visible OR not) to inspect supported_format_slugs.
    const targetSource = options.find((o) => o.slug === slug);
    const supports = targetSource?.supported_format_slugs ?? null;
    const formatStillValid =
      !currentFormatSlug ||
      supports === null ||
      supports.includes(currentFormatSlug);

    let fallbackFormatSlug: string | null = null;
    let fallbackFormatLabel: string | null = null;
    let oldFormatLabel: string | null = null;
    if (!formatStillValid && currentFormatSlug) {
      const fallback = pickFallbackFormat(allFormats, currentFormatSlug, supports);
      if (fallback) {
        fallbackFormatSlug = fallback.slug;
        fallbackFormatLabel = fallback.display_name;
        oldFormatLabel =
          allFormats.find((f) => f.slug === currentFormatSlug)?.display_name ??
          currentFormatSlug;
      }
    }

    const params = new URLSearchParams(searchParams.toString());
    params.set("source", slug);
    if (fallbackFormatSlug) {
      params.set("format", fallbackFormatSlug);
      if (typeof window !== "undefined") {
        window.localStorage.setItem(FORMAT_LOCAL_STORAGE_KEY, fallbackFormatSlug);
      }
    }
    const next = `${pathname}?${params.toString()}`;
    const label = targetSource?.display_name ?? slug;
    // A league page keeps the league's own format, so a swap only reaches
    // other pages.
    const switches = /^\/leagues\/[^/]+/.test(pathname ?? "")
      ? "This league keeps its own format. On other pages the format will switch"
      : "The format will switch";
    setAnnouncement(
      fallbackFormatSlug
        ? `Loading ${label} values. ${switches} to ${fallbackFormatLabel} because ${label} doesn't provide values for ${oldFormatLabel}.`
        : `Loading ${label} values`,
    );
    setPending(true);
    // Saved before the page is replaced, or the load would cancel the save.
    await Promise.all([
      saveSourcePreference(slug).catch(() => {}),
      fallbackFormatSlug ? saveFormatPreference(fallbackFormatSlug).catch(() => {}) : null,
    ]);
    loadLeagueView(next, focusId);
  };

  const onMenuKeyDown = (event: React.KeyboardEvent<HTMLUListElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      triggerRef.current?.focus();
      return;
    }
    if (visibleOptions.length < 2) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      const next = (activeIndex + 1) % visibleOptions.length;
      setActiveIndex(next);
      itemRefs.current[next]?.focus();
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      const prev = activeIndex === 0 ? visibleOptions.length - 1 : activeIndex - 1;
      setActiveIndex(prev);
      itemRefs.current[prev]?.focus();
    } else if (event.key === "Home") {
      event.preventDefault();
      setActiveIndex(0);
      itemRefs.current[0]?.focus();
    } else if (event.key === "End") {
      event.preventDefault();
      const last = visibleOptions.length - 1;
      setActiveIndex(last);
      itemRefs.current[last]?.focus();
    }
  };

  const currentLabel =
    visibleOptions.find((option) => option.slug === effectiveSlug)?.display_name ??
    options.find((option) => option.slug === effectiveSlug)?.display_name ??
    visibleOptions[0]?.display_name ??
    options[0]?.display_name ??
    "Unavailable";

  const inline = placement === "inline";
  // Inline is the touch layout: full width, and 44px tall so the trigger and
  // every option clear the minimum tap target.
  const staticClass = `items-center gap-1.5 border border-line px-3 text-sm font-bold ${
    inline ? "flex min-h-11 w-full" : "inline-flex h-9"
  }`;
  // The header trigger stays 36px to match its neighbors; the invisible
  // ::before strip 4px above and below makes its hit area 44px tall.
  const triggerClass = inline
    ? "flex min-h-11 w-full items-center justify-between gap-1.5 border border-line bg-ground px-3 text-base font-bold text-ink hover:bg-wash aria-disabled:opacity-70"
    : "inline-flex min-h-[44px] items-center gap-1.5 text-base font-bold text-ink hover:text-accent aria-disabled:opacity-70";
  const menuClass = inline
    ? "mt-2 w-full overflow-hidden border border-line bg-ground text-ink"
    : "absolute right-0 z-40 mt-2 w-64 overflow-hidden border border-line bg-ground text-ink";
  // A 2px cyan outline drawn inside the row marks the focused option; the
  // background shift alone was 1.07:1 and could not be seen.
  const itemClass = inline
    ? "flex min-h-11 w-full items-start justify-between gap-3 px-3 py-3 text-left text-sm focus:outline focus:outline-3 focus:outline-focus focus:-outline-offset-2"
    : "flex w-full items-start justify-between gap-3 px-3 py-3 text-left text-sm focus:outline focus:outline-3 focus:outline-focus focus:-outline-offset-2";

  // If no source supports the current format, keep the control visible as a
  // static label so screen-reader users know the affordance still exists and
  // why it's disabled. Same shell as the length-1 branch. Real text, not an
  // aria-label on a span: a label on an element with no role is dropped.
  if (visibleOptions.length === 0) {
    return (
      <span className={`${staticClass} text-ink-muted`}>
        <span className="text-ink-muted">
          <span className="sr-only">Data </span>Source:
        </span>{" "}
        <span>
          Unavailable
          <span className="sr-only">, no data source covers the current format</span>
        </span>
      </span>
    );
  }

  if (visibleOptions.length === 1) {
    return (
      <span className={`${staticClass} text-ink`}>
        <span className="text-ink-muted">
          <span className="sr-only">Data </span>Source:
        </span>{" "}
        <span>{currentLabel}</span>
      </span>
    );
  }

  return (
    <div className="relative">
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        // aria-disabled rather than disabled: a selection returns focus here
        // while the navigation is pending, and a disabled button cannot hold it.
        aria-disabled={pending || undefined}
        onClick={() => {
          if (pending) return;
          setOpen((prev) => !prev);
        }}
        className={triggerClass}
      >
        <span className={inline ? "flex items-center gap-1.5" : "contents"}>
          <span className="text-ink-muted">
            <span className="sr-only">Data </span>Source:
          </span>{" "}
          <span>{currentLabel}</span>
        </span>
        <span aria-hidden="true" className="text-ink-subtle">▾</span>
      </button>
      <span aria-live="polite" className="sr-only">
        {announcement}
      </span>
      {open && (
        <ul
          ref={menuRef}
          role="menu"
          aria-labelledby={menuHeadingId}
          onKeyDown={onMenuKeyDown}
          className={menuClass}
        >
          {/* Single, presentation-only header. The menu's aria-labelledby
              wires this up so screen readers announce it as the menu's
              accessible name on open. Not focusable; arrow keys skip it. */}
          <li role="presentation" className="border-b border-line-soft">
            <p
              id={menuHeadingId}
              className="px-3 pt-2.5 pb-2 text-xs text-ink-muted"
            >
              Choose which site's values to display
            </p>
          </li>
          {visibleOptions.map((option, index) => {
            const isSelected = option.slug === effectiveSlug;
            const formatSupported = supportsCurrentFormat(option);
            const fallbackPreview =
              !formatSupported && currentFormatSlug
                ? pickFallbackFormat(
                    allFormats,
                    currentFormatSlug,
                    option.supported_format_slugs,
                  )
                : null;
            const currentFormatLabel = currentFormatSlug
              ? allFormats.find((f) => f.slug === currentFormatSlug)?.display_name ??
                currentFormatSlug
              : null;
            // The three warning channels CLAUDE.md requires, split so nothing
            // is read twice. The aria-label carries the WARNING (and starts
            // with the visible text, so a voice command naming what is on
            // screen still matches, WCAG 2.5.3). The role="tooltip" element,
            // wired through aria-describedby, carries only the RESULT: the
            // format the reader will land on. The visible "(changes format)"
            // note is the sighted twin of the label, and the tooltip becomes
            // visible on hover and on keyboard focus.
            const ariaLabel = !formatSupported
              ? fallbackPreview
                ? `${option.display_name} (changes format). Warning: selecting this will switch your format from ${currentFormatLabel} to ${fallbackPreview.display_name} because ${option.display_name} doesn't provide values for ${currentFormatLabel}.`
                : `${option.display_name} (changes format). Warning: ${option.display_name} doesn't provide values for ${currentFormatLabel}.`
              : undefined;
            const tooltipId = `${menuHeadingId}-tip-${index}`;
            const tooltipText = !formatSupported
              ? fallbackPreview
                ? `New format: ${fallbackPreview.display_name}`
                : `No format fits ${option.display_name}`
              : null;
            return (
              <li
                key={option.slug}
                role="none"
                className="group border-b border-line-soft last:border-b-0"
              >
                <button
                  ref={(el) => {
                    itemRefs.current[index] = el;
                  }}
                  type="button"
                  // menuitemradio + aria-checked: the checkmark is decorative,
                  // so the current source is announced by the state instead.
                  role="menuitemradio"
                  aria-checked={isSelected}
                  tabIndex={index === activeIndex ? 0 : -1}
                  onClick={() => void selectSource(option.slug)}
                  aria-label={ariaLabel}
                  aria-describedby={tooltipText ? tooltipId : undefined}
                  className={`${itemClass} ${isSelected ? "bg-ink text-ground" : "text-ink hover:bg-wash"}`}
                >
                  <span className="flex flex-col gap-0.5">
                    <span className="flex items-center gap-1.5">
                      {/* FF Beacon is our proprietary source: mark its row with
                          the brand logo so it reads as "our values" in the list.
                          Every other source stays icon-free. Sized 1em so it sits
                          inline without changing the option row's height. */}
                      {option.slug === BEACON_SOURCE_SLUG && <BeaconValueIcon />}
                      <span className="font-medium">{option.display_name}</span>
                      {!formatSupported && (
                        <span className={`text-xs font-normal ${isSelected ? "" : "text-accent"}`}>
                          (changes format)
                        </span>
                      )}
                    </span>
                    {tooltipText && (
                      // In the flow of the row rather than floating: the menu
                      // clips anything positioned outside it. Hidden until the
                      // row is hovered or focused; aria-describedby still
                      // reads it while it is hidden.
                      <span
                        id={tooltipId}
                        role="tooltip"
                        className={`hidden text-xs font-normal group-hover:block group-focus-within:block ${isSelected ? "" : "text-ink-muted"}`}
                      >
                        {tooltipText}
                      </span>
                    )}
                  </span>
                  {isSelected && (
                    <span className="shrink-0" aria-hidden="true">
                      ✓
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
