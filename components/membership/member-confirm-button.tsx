"use client";

/** Cancel renewal, or move to a smaller plan, confirmed in the house dialog. */

import { useId, useState, useTransition } from "react";
import type { Route } from "next";
import { useRouter } from "next/navigation";
import {
  cancelMembershipRenewalAction,
  changeMembershipPlanAction,
} from "@/app/actions/membership-manage";
import { SlideUpDialog } from "@/components/slide-up-dialog";
import { useMemberAnnounce } from "./member-announcer";
import type { ChangeControl } from "./member-state";

export function MemberConfirmButton({
  control,
}: {
  control: Extract<ChangeControl, { type: "confirm" }>;
}) {
  const router = useRouter();
  const announce = useMemberAnnounce();
  const titleId = useId();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();

  const close = () => {
    setOpen(false);
    setError("");
  };

  const confirm = () => {
    setError("");
    startTransition(async () => {
      try {
        const result = control.plan
          ? await changeMembershipPlanAction(control.plan)
          : await cancelMembershipRenewalAction();
        if (result.ok) {
          setOpen(false);
          announce(result.message);
          router.refresh();
        } else if (result.code === "signin") {
          router.push(result.next as Route);
        } else if (result.code === "checkout") {
          router.push(result.redirect as Route);
        } else {
          setError(result.message);
          router.refresh();
        }
      } catch {
        setError("That did not go through. Nothing changed. Try again.");
      }
    });
  };

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="ss-btn ss-btn-outline ss-btn-sm">
        {control.label}
      </button>
      <SlideUpDialog
        open={open}
        onClose={close}
        label={control.title}
        labelledBy={titleId}
        desktopPlacement="center"
      >
        <h2 id={titleId} className="text-lg font-bold text-ink">
          {control.title}
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-ink-muted">{control.text}</p>
        {error && (
          <p role="alert" className="mt-3 text-sm font-medium text-signal-danger">
            {error}
          </p>
        )}
        <div className="mt-6 flex flex-col gap-3 sm:flex-row">
          <button
            type="button"
            onClick={confirm}
            disabled={pending}
            className={`ss-btn ss-btn-sm ${control.plan ? "ss-btn-violet" : "ss-btn-flare"}`}
          >
            {pending ? "Working" : control.confirmLabel}
          </button>
          <button type="button" onClick={close} className="ss-btn ss-btn-outline ss-btn-sm">
            {control.keepLabel}
          </button>
        </div>
      </SlideUpDialog>
    </>
  );
}
