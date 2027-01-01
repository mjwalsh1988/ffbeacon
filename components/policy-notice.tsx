"use client";

import { Fragment, useState } from "react";
import Link from "next/link";
import { formatEasternLongDate } from "@/lib/datetime";
import {
  POLICY_NOTICE,
  POLICY_NOTICE_COOKIE,
  POLICY_NOTICE_COOKIE_MAX_AGE,
} from "@/lib/legal/policy-notice";

const FOCUS =
  "focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus";

/**
 * Plain text in the normal reading order. It is not announced and takes no
 * focus. Dismissing it removes the button, so focus goes to the page content
 * rather than falling back to the top of the document.
 *
 * data-room-keep: a maximized mock draft room hides the site around it, and not
 * this, as the policies promise the notice (app/globals.css).
 */
export function PolicyNotice() {
  const [open, setOpen] = useState(true);
  if (!open) return null;

  const dismiss = () => {
    const secure = window.location.protocol === "https:" ? "; Secure" : "";
    document.cookie = `${POLICY_NOTICE_COOKIE}=${POLICY_NOTICE.date}; Path=/; Max-Age=${POLICY_NOTICE_COOKIE_MAX_AGE}; SameSite=Lax${secure}`;
    setOpen(false);
    const main = document.getElementById("main");
    main?.setAttribute("tabindex", "-1");
    main?.focus({ preventScroll: true });
  };

  return (
    <section aria-label="Policy change" data-room-keep="" className="border-b border-line">
      <div className="ss-page flex min-h-11 flex-wrap items-center justify-between gap-x-4 text-sm text-ink">
        <p className="py-2">
          We changed our{" "}
          {POLICY_NOTICE.pages.map((page, i) => (
            <Fragment key={page.href}>
              {i > 0 && " and "}
              <Link
                href={page.href}
                prefetch={false}
                className={`font-semibold text-accent underline underline-offset-2 ${FOCUS}`}
              >
                {page.label}
              </Link>
            </Fragment>
          ))}{" "}
          on {formatEasternLongDate(`${POLICY_NOTICE.date}T12:00:00Z`)}.
        </p>
        <button
          type="button"
          onClick={dismiss}
          aria-label="Dismiss the policy change notice"
          className={`inline-flex min-h-11 min-w-11 items-center justify-center font-semibold text-ink-muted underline underline-offset-2 hover:text-ink ${FOCUS}`}
        >
          Dismiss
        </button>
      </div>
    </section>
  );
}
