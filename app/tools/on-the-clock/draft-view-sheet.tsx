"use client";

/**
 * Switching draft view on a phone.
 *
 * The eight views live in the site navigation rail, which is where they belong
 * and which is the whole point of the rail. But the rail only exists from lg up.
 * Below that the same rows are in the site navigation drawer, and reaching them
 * costs opening a modal from the header, finding the section, and pressing a
 * row. That is fine for browsing the site and wrong for a live draft, where the
 * clock is running and switching view is the thing you do most.
 *
 * So below lg the room carries its own switcher: one control naming the view you
 * are on, opening a sheet of all eight. It rides in the same docking bar as the
 * Quick info sheet (see sidebar-sheet.tsx), so it follows you down the page
 * rather than scrolling away, and there is one bar rather than two competing for
 * the same docked position.
 *
 * The rail rows remain the canonical switcher. This is the same eight actions
 * reached a shorter way, so nothing here is exclusive to the small layout.
 */

import { useCallback, useId, useState } from "react";
import { ChevronUp, X } from "lucide-react";
import { BottomSheet } from "@/components/bottom-sheet";
import { navIcon } from "@/components/app-shell/nav-icons";
import type { DraftRailView } from "./draft-room-rail";

export function DraftViewSheet<Id extends string>({
  views,
  activeView,
  onSelect,
}: {
  views: ReadonlyArray<DraftRailView<Id>>;
  activeView: Id;
  onSelect: (id: Id) => void;
}) {
  const [open, setOpen] = useState(false);
  const headingId = useId();
  const close = useCallback(() => setOpen(false), []);

  const current = views.find((v) => v.id === activeView) ?? views[0];
  const CurrentIcon = navIcon(current.icon);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        // aria-haspopup="dialog" and nothing else, matching the Quick info bar:
        // aria-expanded is a disclosure property and this opens a modal rather
        // than expanding in place.
        aria-haspopup="dialog"
        aria-label={`Draft view: ${current.label}. Change view.`}
        className="flex min-h-12 min-w-0 flex-1 items-center gap-2.5 border-t-3 border-line px-4 text-left hover:bg-wash lg:hidden"
      >
        <CurrentIcon aria-hidden="true" className="h-4 w-4 shrink-0 text-ink" />
        <span aria-hidden="true" className="min-w-0 flex-1 truncate">
          <span className="ss-label block font-semibold text-ink-muted">
            View
          </span>
          <span className="block truncate text-sm font-bold leading-tight text-ink">
            {current.label}
          </span>
        </span>
        <ChevronUp aria-hidden="true" className="h-4 w-4 shrink-0 text-ink-muted" />
      </button>

      <BottomSheet
        open={open}
        onClose={close}
        label="Draft views"
        labelledBy={headingId}
        hideAboveClass="lg:hidden"
        showClose={false}
      >
        <div className="flex items-center justify-between gap-3 px-4 pb-1 pt-3">
          <h2 id={headingId} className="ss-display text-[30px] text-ink">
            Draft views
          </h2>
          <button
            type="button"
            onClick={close}
            aria-label="Close draft views"
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center border-2 border-line text-ink hover:bg-wash"
          >
            <X aria-hidden="true" className="h-4 w-4" />
          </button>
        </div>

        <nav aria-label="Draft views" className="px-4 pb-4 pt-2">
          <ul className="border-t-3 border-line">
            {views.map((v) => {
              const Icon = navIcon(v.icon);
              const isActive = v.id === activeView;
              return (
                <li key={v.id}>
                  <button
                    type="button"
                    onClick={() => {
                      onSelect(v.id);
                      close();
                    }}
                    // "true" rather than "page": a draft view is a state of this
                    // page rather than a page of its own.
                    aria-current={isActive ? "true" : undefined}
                    className={`flex min-h-[3.25rem] w-full items-center gap-3 border-b border-line px-1 py-2 text-left hover:bg-wash ${
                      isActive ? "bg-wash" : ""
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className="flex h-9 w-9 shrink-0 items-center justify-center text-ink"
                    >
                      <Icon className="h-[18px] w-[18px]" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span
                        className={`block text-base text-ink ${
                          isActive ? "font-extrabold underline decoration-[3px] underline-offset-4" : "font-semibold"
                        }`}
                      >
                        {v.label}
                      </span>
                      <span className="block text-sm text-ink-muted">{v.hint}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>
      </BottomSheet>
    </>
  );
}
