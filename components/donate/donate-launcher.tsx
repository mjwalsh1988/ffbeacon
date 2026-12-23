"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { SlideUpDialog } from "@/components/slide-up-dialog";
import { DonateForm } from "@/components/donate/donate-form";
import { trackEvent } from "@/lib/analytics";

/**
 * The Donate control in the site header, and the panel it opens.
 *
 * It sits to the RIGHT of search (and of Ask BEAM when that is switched on),
 * at the far end of the control cluster, because it is the one control there that is not part of using the
 * product. A reader reaching for search should hit search.
 *
 * THE LABEL IS VISIBLE FROM `sm` UP AND IS AN ICON BELOW IT. Every other
 * control in that row is a 36px square, and a fourth square with a heart in it
 * is a guess rather than a label. Where there is room, the word "Donate" is on
 * screen; where there is not, the icon carries the same accessible name it
 * always had, so nothing is hidden from anybody at any width, only drawn
 * differently.
 *
 * The panel is the house dialog: up from the bottom edge on a phone, in from
 * the right on a desktop, with the focus trap, the Escape handler and the
 * scroll lock that come with it. Unlike the BEAM panel it is UNMOUNTED on close
 * rather than kept alive, because a half-typed donation amount is not a
 * conversation worth preserving, and a fresh panel is a fresh, correct default.
 */
export function DonateLauncher({
  /** Resolved on the server from the Stripe key. See DonateForm. */
  cardEnabled = true,
}: {
  cardEnabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const headingId = useId();
  const pathname = usePathname();
  const lastPathname = useRef(pathname);

  const close = useCallback(() => setOpen(false), []);

  // A completed route change closes the panel. The header lives in the root
  // layout and is not remounted between routes, so a panel opened on one page
  // would otherwise outlive it, holding body scroll locked over a page the
  // reader has already moved on from.
  useEffect(() => {
    if (lastPathname.current === pathname) return;
    lastPathname.current = pathname;
    setOpen(false);
  }, [pathname]);

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setOpen(true);
          trackEvent("donate_open", { surface: "header_modal" });
        }}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label="Donate to FF Beacon"
        // A plain text control in the masthead style: bold 16 px, 44 px tall.
        className="inline-flex min-h-[44px] items-center text-base font-bold text-ink hover:text-accent"
      >
        Donate
      </button>

      <SlideUpDialog
        open={open}
        onClose={close}
        label="Donate to FF Beacon"
        labelledBy={headingId}
        closeLabel="Close the donation panel"
      >
        <div className="px-6 pb-6 pt-1">
          {/* A div, not a header. An HTML `header` maps to the banner landmark
              unless it descends from article, aside, main, nav or section, and a
              role="dialog" div is none of those, so this panel would publish a
              second banner alongside the site header. */}
          <div className="border-b border-line-soft pb-6">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-accent">
              Support the work
            </p>
            <h2 id={headingId} className="mt-2 text-lg font-bold tracking-tight text-ink">
              Donate to FF Beacon
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-ink-muted">
              Every tool here is free and stays free. The servers, the data feeds and
              the domain are paid for out of one pocket, and a donation puts something
              back in it.
            </p>
          </div>

          <DonateForm surface="header_modal" cardEnabled={cardEnabled} className="mt-6" />
        </div>
      </SlideUpDialog>
    </>
  );
}
