"use client";

/**
 * Drawn when the member lands back from Stripe's card page. Moves the renewal to
 * the new card once, announces the result and drops the query from the address.
 */

import { useEffect, useRef } from "react";
import type { Route } from "next";
import { useRouter } from "next/navigation";
import { applyMembershipCardAction } from "@/app/actions/membership-manage";
import { useMemberAnnounce } from "./member-announcer";

export function MemberCardReturn() {
  const router = useRouter();
  const announce = useMemberAnnounce();
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const finish = (message: string, payUrl?: string) => {
      announce(message, payUrl ? { href: payUrl, label: "Confirm or pay on Stripe" } : undefined);
      router.replace("/my-beacon/membership" as Route, { scroll: false });
    };
    applyMembershipCardAction()
      .then((result) => {
        if (!result.ok && result.code === "signin") router.push(result.next as Route);
        else finish(result.message, result.ok ? result.payUrl : undefined);
      })
      .catch(() =>
        finish("We could not move your renewal to the new payment method. Choose Update your payment method again."),
      );
  }, [announce, router]);

  return null;
}
