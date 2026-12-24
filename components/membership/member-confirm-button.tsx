"use client";

/**
 * Cancel renewal, move to a smaller plan, or keep the current one, confirmed in
 * the house dialog. A cancel beside a waiting season pass renewal has two answers:
 * this renewal only, or both.
 */

import { useId, useState, useTransition } from "react";
import type { Route } from "next";
import { useRouter } from "next/navigation";
import {
  cancelMembershipRenewalAction,
  changeMembershipPlanAction,
  keepMembershipPlanAction,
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
  const textId = useId();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();
  const [both, setBoth] = useState(false);

  // The request goes on whatever the dialog does, so it stays open for the answer.
  const close = () => {
    if (pending) return;
    setOpen(false);
    setError("");
  };

  const confirm = (cancelBoth = false) => {
    if (pending) return;
    setBoth(cancelBoth);
    setError("");
    startTransition(async () => {
      try {
        const result = control.keep
          ? await keepMembershipPlanAction()
          : control.plan
            ? await changeMembershipPlanAction(control.plan)
            : await cancelMembershipRenewalAction({
                scope: cancelBoth ? "both" : (control.scope ?? "current"),
              });
        if (result.ok) {
          setOpen(false);
          announce(result.message);
          router.refresh();
        } else if (result.code === "signin") {
          router.push(result.next as Route);
        } else if (result.code === "checkout") {
          router.push(result.redirect as Route);
        } else {
          // The refresh can remove this control and its dialog, so the reason is
          // read from the announcer, which stays.
          setOpen(false);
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
      <button type="button" onClick={() => setOpen(true)} className="ss-btn ss-btn-outline ss-btn-sm">
        {control.label}
      </button>
      <SlideUpDialog
        open={open}
        onClose={close}
        label={control.title}
        labelledBy={titleId}
        describedBy={textId}
        desktopPlacement="center"
      >
        <h2 id={titleId} className="text-lg font-bold text-ink">
          {control.title}
        </h2>
        <p id={textId} className="mt-2 text-sm leading-relaxed text-ink-muted">
          {control.text}
        </p>
        <p role="status" className="sr-only">
          {pending ? "Working on it." : ""}
        </p>
        {error && (
          <p role="alert" className="mt-3 text-sm font-medium text-signal-danger">
            {error}
          </p>
        )}
        <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
          <button
            type="button"
            onClick={() => confirm()}
            // Not disabled: that would drop focus out of the dialog.
            aria-disabled={pending}
            className={`ss-btn ss-btn-sm ${control.plan ? "ss-btn-violet" : "ss-btn-flare"}`}
          >
            {pending && !both ? "Working" : control.confirmLabel}
          </button>
          {control.bothLabel && (
            <button
              type="button"
              onClick={() => confirm(true)}
              aria-disabled={pending}
              className="ss-btn ss-btn-flare ss-btn-sm"
            >
              {pending && both ? "Working" : control.bothLabel}
            </button>
          )}
          <button
            type="button"
            onClick={close}
            aria-disabled={pending}
            className="ss-btn ss-btn-outline ss-btn-sm"
          >
            {control.keepLabel}
          </button>
        </div>
      </SlideUpDialog>
    </>
  );
}
