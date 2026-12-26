"use client";

/** Sends the member to Stripe's hosted page to add a new card. */

import { useState, useTransition } from "react";
import type { Route } from "next";
import { useRouter } from "next/navigation";
import { updateMembershipCardAction } from "@/app/actions/membership-manage";

export function MemberCardButton({
  quiet = false,
  describedBy,
}: {
  quiet?: boolean;
  /** Text to hear before pressing, such as a charge that saving a card makes. */
  describedBy?: string;
}) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();

  const open = () => {
    if (pending) return;
    setError("");
    startTransition(async () => {
      try {
        const result = await updateMembershipCardAction();
        if (result.ok) window.location.assign(result.url);
        else if (result.code === "signin") router.push(result.next as Route);
        else setError(result.message);
      } catch {
        setError("That did not go through. Nothing changed. Try again.");
      }
    });
  };

  return (
    <>
      <button
        type="button"
        onClick={open}
        aria-disabled={pending}
        aria-describedby={describedBy}
        className={
          quiet
            ? "inline-flex min-h-11 min-w-11 items-center font-semibold text-accent underline underline-offset-2 focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
            : "ss-btn ss-btn-violet"
        }
      >
        {pending ? "Opening" : "Update your payment method"}
      </button>
      <span role="status" className="sr-only">
        {pending ? "Working on it." : ""}
      </span>
      {error && (
        <p role="alert" className="mt-2 text-sm font-medium text-signal-danger">
          {error}
        </p>
      )}
    </>
  );
}
