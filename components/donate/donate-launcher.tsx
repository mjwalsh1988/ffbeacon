"use client";

import { Suspense, lazy, useCallback, useEffect, useId, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { SlideUpDialog } from "@/components/slide-up-dialog";
import { GuideErrorBoundary } from "@/components/signal-guide/guide-error-boundary";
import { trackEvent } from "@/lib/analytics";

// The form is its own chunk: most readers never open the panel, and the header
// is on every page. A function, because a lazy component keeps a failed
// download for good, so trying again needs a new one.
const loadDonateForm = () => import("@/components/donate/donate-form");
const createDonateForm = (onFail: () => void) =>
  lazy(() =>
    loadDonateForm()
      .then((mod) => ({ default: mod.DonateForm }))
      .catch((error: unknown) => {
        onFail();
        throw error;
      }),
  );
/** Fetch early on the first sign of intent. A failure is shown on open. */
const warm = () => void loadDonateForm().catch(() => {});

/**
 * The Donate control in the site header, and the panel it opens.
 *
 * It sits to the RIGHT of search, at the far end of the control cluster,
 * because it is the one control there that is not part of using the product. A
 * reader reaching for search should hit search.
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
 * scroll lock that come with it. It is UNMOUNTED on close rather than kept
 * alive, because a half-typed donation amount is not a conversation worth
 * preserving, and a fresh panel is a fresh, correct default.
 */
export function DonateLauncher({
  /** Resolved on the server from the Stripe key. See DonateForm. */
  cardEnabled = true,
}: {
  cardEnabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  // Set by the download itself, so a failure that lands after the panel was
  // closed is still known at the next open.
  const downloadFailed = useRef(false);
  const markFailed = () => {
    downloadFailed.current = true;
  };
  const [form, setForm] = useState(() => ({
    Component: createDonateForm(markFailed),
    attempt: 0,
  }));
  const [loadFailed, setLoadFailed] = useState(false);
  const DonateForm = form.Component;
  const headingId = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const pathname = usePathname();
  const lastPathname = useRef(pathname);

  const close = useCallback(() => setOpen(false), []);

  const retry = () => {
    downloadFailed.current = false;
    setForm((f) => ({ Component: createDonateForm(markFailed), attempt: f.attempt + 1 }));
    setLoadFailed(false);
  };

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
          if (loadFailed || downloadFailed.current) retry();
          setOpen(true);
          trackEvent("donate_open", { surface: "header_modal" });
        }}
        onPointerEnter={warm}
        onFocus={warm}
        onTouchStart={warm}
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
            <h2
              ref={headingRef}
              id={headingId}
              tabIndex={-1}
              className="mt-2 text-lg font-bold tracking-tight text-ink">
              Donate to FF Beacon
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-ink-muted">
              Most of what is here is free. The servers, the data feeds and
              the domain are paid for out of one pocket, and a donation puts something
              back in it.
            </p>
          </div>

          {loadFailed ? (
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <p role="alert" className="text-sm text-ink">
                The donation form could not load.
              </p>
              <button
                type="button"
                onClick={() => {
                  // This button goes away, so focus goes to the heading first.
                  headingRef.current?.focus();
                  retry();
                }}
                className="ss-btn ss-btn-outline ss-btn-sm min-h-11"
              >
                Try again
              </button>
              <a href="/donate" className="ss-btn ss-btn-outline ss-btn-sm min-h-11">
                Open the donation page
              </a>
            </div>
          ) : (
            <GuideErrorBoundary key={form.attempt} onError={() => setLoadFailed(true)}>
              <Suspense
                fallback={
                  <p role="status" className="mt-6 min-h-[20rem] text-sm text-ink-muted">
                    Loading the donation form
                  </p>
                }
              >
                <DonateForm surface="header_modal" cardEnabled={cardEnabled} className="mt-6" />
              </Suspense>
            </GuideErrorBoundary>
          )}
        </div>
      </SlideUpDialog>
    </>
  );
}
