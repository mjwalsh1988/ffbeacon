"use client";

/** Turning renewal back on charges nothing today, so it has no dialog. */

import { useState, useTransition } from "react";
import type { Route } from "next";
import { useRouter } from "next/navigation";
import { resumeMembershipRenewalAction } from "@/app/actions/membership-manage";
import { useMemberAnnounce } from "./member-announcer";

export function MemberResumeButton() {
  const router = useRouter();
  const announce = useMemberAnnounce();
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();

  const resume = () => {
    if (pending) return;
    setError("");
    startTransition(async () => {
      try {
        const result = await resumeMembershipRenewalAction();
        if (result.ok) {
          announce(result.message);
          router.refresh();
        } else if (result.code === "signin") {
          router.push(result.next as Route);
        } else {
          // The refresh can remove this button, so the reason is read from the
          // announcer, which stays.
          announce(result.message);
          router.refresh();
        }
      } catch {
        setError("That did not go through. Nothing changed. Try again.");
      }
    });
  };

  return (
    <>
      <button type="button" onClick={resume} aria-disabled={pending} className="ss-btn ss-btn-violet">
        {pending ? "Working" : "Turn renewal back on"}
      </button>
      <span role="status" className="sr-only">
        {pending ? "Working on it." : ""}
      </span>
      {error && (
        <p role="alert" className="mt-3 text-sm font-medium text-signal-danger">
          {error}
        </p>
      )}
    </>
  );
}
