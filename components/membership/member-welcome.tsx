"use client";

/**
 * The confirmation a buyer lands on after paying on Stripe's page (design section 2.8).
 * Its heading takes focus, which reads it once. While Stripe's confirmation is
 * still on the way the buyer refreshes by hand, so nothing moves on its own.
 */

import { useEffect, useRef } from "react";
import type { Route } from "next";
import Link from "next/link";

export function MemberWelcome({
  confirmed,
  started,
  sentence,
  review,
}: {
  confirmed: boolean;
  /** False when the access just bought begins on a later day. */
  started: boolean;
  /** The access sentence, used once the payment is confirmed. */
  sentence: string;
  /** "Basic" or "Premium" when the purchase includes a review. */
  review: "Basic" | "Premium" | null;
}) {
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    heading.current?.focus();
  }, [confirmed]);

  return (
    <div className="mb-6 border border-line px-4 py-4">
      <h2 ref={heading} tabIndex={-1} className="ss-display text-3xl text-ink">
        {!confirmed
          ? "Your payment is going through"
          : started
            ? "You have Beacon Plus"
            : "Your payment went through"}
      </h2>
      <p className="mt-2 max-w-[65ch] text-base leading-relaxed text-ink">
        {confirmed
          ? sentence
          : "We do not have the confirmation yet. It usually takes less than a minute, so refresh this page in a moment. A bank payment can take a few business days, and we email you when it clears."}
      </p>
      {confirmed && review && (
        <p className="mt-2 max-w-[65ch] text-base leading-relaxed text-ink">
          Your {review} Review code is on its way by email. It will also be listed below.
        </p>
      )}
      {confirmed ? (
        <Link href={"/tools/league-pulse" as Route} className="ss-btn ss-btn-violet mt-4">
          Open League Pulse
        </Link>
      ) : (
        // A full load, so the payment is checked again.
        <a href="/my-beacon/membership?welcome=1" className="ss-btn ss-btn-outline mt-4">
          Refresh this page
        </a>
      )}
    </div>
  );
}
