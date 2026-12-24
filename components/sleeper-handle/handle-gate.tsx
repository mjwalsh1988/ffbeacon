"use client";

import Link from "next/link";
import { useId, type ReactNode } from "react";
import { AccountUnreadNote } from "@/components/sleeper-handle/account-unread-note";
import { SaveHandleForm } from "@/components/sleeper-handle/save-handle-form";
import { SaveHandleNotice } from "@/components/sleeper-handle/save-handle-notice";
import {
  SleeperIdentityCard,
  type IdentityCardStatus,
  type ShownIdentity,
} from "@/components/sleeper-handle/identity-card";
import {
  gateReadFailed,
  type HandleGateState,
  type SavedSleeperHandle,
  type SleeperViewer,
} from "@/lib/sleeper-handle/types";

/**
 * Which of the three pieces a given state renders.
 *
 * Pure, exported, and tested on its own, so the four states are asserted
 * without standing up a DOM. `card` and `notice` are never both true: the card
 * IS the notice for a reader who already saved a handle.
 */
export type GateRenderPlan = {
  /** The identity card, with the form as its disclosure. */
  card: boolean;
  /** The tool's own form, on screen and unwrapped. */
  form: boolean;
  /** The guest's "make an account" line under the form. */
  notice: "guest" | null;
  /** The separate "save your Sleeper account" form under the lookup form. */
  save: boolean;
};

export function gateRenderPlan(
  state: HandleGateState,
  options: {
    /**
     * The page shows the save notice somewhere else on this render (above a
     * guest's league list on League Pulse), so the gate leaves its own out
     * and the page still carries the notice exactly once.
     */
    hideNotice?: boolean;
  } = {},
): GateRenderPlan {
  // Neither "sign in" nor "save yours" is known to be true. Looking up still works.
  if (gateReadFailed(state)) {
    return { card: false, form: true, notice: null, save: false };
  }
  switch (state.kind) {
    case "guest":
      // No account, so nothing to save into. The notice carries the sign-in link.
      return {
        card: false,
        form: true,
        notice: options.hideNotice === true ? null : "guest",
        save: false,
      };
    case "member-unsaved":
      return { card: false, form: true, notice: null, save: true };
    case "member-saved":
    case "member-overridden":
      // The form still exists, behind the card's button. It only looks up.
      return { card: true, form: false, notice: null, save: false };
  }
}

/** Where a saved account is changed. A tool page only ever looks one up. */
export const MANAGE_ACCOUNT_HREF = "/my-beacon/sleeper-leagues";

/**
 * The composer every username surface renders.
 *
 * A tool keeps its own form and its own submit semantics; this decides
 * whether that form is on screen at all, and what sits around it.
 *
 * LOOKING UP AND SAVING ARE TWO THINGS
 *   The tool's form looks a username up, any username, as often as the reader
 *   likes. It never saves. Saving "my Sleeper account" is its own form, shown
 *   here only while nothing is saved. Once an account is saved it is changed on
 *   My Sleeper Leagues, and the lookup says so.
 */
export function SleeperHandleGate({
  state,
  toolName,
  nextPath,
  headingLevel = 2,
  status = "idle",
  statusMessage,
  onRetry,
  renderForm,
  manageHref,
  clearHref,
  showing,
  actions,
  changeLabel,
  hideNotice = false,
  onAccountSaved,
  compact = false,
  className,
}: {
  state: HandleGateState;
  toolName: string;
  /** Current path, for the guest notice's sign-in link. */
  nextPath: string;
  headingLevel?: 1 | 2 | 3;
  status?: IdentityCardStatus;
  statusMessage?: string | null;
  onRetry?: () => void;
  renderForm: (ctx: {
    /** True while the form is inside the card's disclosure. */
    inCard: boolean;
    handle: SavedSleeperHandle | null;
    viewer: SleeperViewer | null;
  }) => ReactNode;
  manageHref?: string;
  clearHref?: string;
  /** Straight through to the card: the list is somebody else's. */
  showing?: ShownIdentity | null;
  actions?: ReactNode;
  /** The card's disclosure button. Straight through; the default is "Look up a username". */
  changeLabel?: string;
  /**
   * Leave the save notice out, because the page renders it elsewhere on this
   * render. The form is unaffected.
   */
  hideNotice?: boolean;
  /** After the separate save form saved an account, for a tool that then loads it. */
  onAccountSaved?: (handle: SavedSleeperHandle) => void;
  /**
   * Straight through to the card, and meaningless without one.
   *
   * The three formless states render a form rather than a card, and a form has
   * nothing to shrink, so this is deliberately not threaded into that branch.
   */
  compact?: boolean;
  className?: string;
}) {
  const plan = gateRenderPlan(state, { hideNotice });
  const headingId = useId();
  const Heading = `h${headingLevel}` as "h1" | "h2" | "h3";
  const handle =
    state.kind === "member-saved" || state.kind === "member-overridden"
      ? state.handle
      : null;
  const viewer = state.kind === "member-overridden" ? state.viewer : null;

  if (plan.card && handle) {
    return (
      <SleeperIdentityCard
        toolName={toolName}
        handle={handle}
        viewer={viewer}
        headingLevel={headingLevel}
        status={status}
        statusMessage={statusMessage}
        onRetry={onRetry}
        manageHref={manageHref}
        clearHref={clearHref}
        showing={showing}
        actions={actions}
        changeLabel={changeLabel}
        compact={compact}
        className={className}
      >
        <p className="mb-4 max-w-[65ch] text-base leading-relaxed text-ink-muted">
          Look up anyone here. It does not change your saved account, @
          {handle.username}, and Beacon Plus benefits apply only to @
          {handle.username}.{" "}
          <Link href={MANAGE_ACCOUNT_HREF} className="ss-link">
            Change my Sleeper account
          </Link>
        </p>
        {renderForm({ inCard: true, handle, viewer })}
      </SleeperIdentityCard>
    );
  }

  const form = renderForm({ inCard: false, handle: null, viewer: null });
  if (plan.save) {
    const headingClass = "text-[18px] font-bold leading-snug text-ink";
    return (
      <div className={className}>
        <section aria-labelledby={`${headingId}-lookup`}>
          <Heading id={`${headingId}-lookup`} className={headingClass}>
            Look up a username
          </Heading>
          <p className="mb-4 mt-1 text-base leading-relaxed text-ink-muted">
            Any Sleeper username works here. Nothing is saved.
          </p>
          {form}
        </section>
        <section
          aria-labelledby={`${headingId}-save`}
          className="mt-8 border-t border-line pt-6"
        >
          <Heading id={`${headingId}-save`} className={headingClass}>
            Save my Sleeper account
          </Heading>
          <p className="mb-4 mt-1 max-w-[65ch] text-base leading-relaxed text-ink-muted">
            Save yours and every tool opens with your leagues loaded.
          </p>
          <SaveHandleForm
            limit={state.kind === "member-unsaved" ? state.limit : null}
            onSaved={onAccountSaved}
          />
        </section>
      </div>
    );
  }

  return (
    <div className={className}>
      {gateReadFailed(state) && <AccountUnreadNote className="mb-4" />}
      {form}
      {plan.notice && <SaveHandleNotice nextPath={nextPath} />}
    </div>
  );
}
