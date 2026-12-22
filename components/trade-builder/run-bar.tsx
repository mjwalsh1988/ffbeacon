import type { ReactNode } from "react";
import type { Route } from "next";
import Link from "next/link";
import { Loader2 } from "lucide-react";

export type RunBarAction =
  | {
      kind: "button";
      label: string;
      /** Decorative; pass it with aria-hidden. */
      icon?: ReactNode;
      onClick?: () => void;
      disabled?: boolean;
      /** Swaps the icon for a spinner and ignores presses, keeping focus on the
       * button. The caller also changes the label. */
      busy?: boolean;
    }
  | { kind: "link"; label: string; icon?: ReactNode; href: string };

export interface RunBarProps {
  action: RunBarAction;
  /** Unique on the page. The action is described by the hint with this id. */
  hintId: string;
  /** Why the action is not ready, or what it does. */
  hint: string;
  /** Secondary actions, after the primary one. */
  children?: ReactNode;
}

/**
 * The bar that runs a trade. The hint stays first in the DOM so it is read
 * before the action on mobile, where it sits above it; `sm:flex-row-reverse`
 * puts the action on the left on desktop. The hint is also the action's
 * description, so it is announced with the action either way.
 */
export function RunBar({ action, hintId, hint, children }: RunBarProps) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row-reverse sm:items-center sm:justify-between">
      <p id={hintId} className="text-sm text-ink-muted sm:text-right">
        {hint}
      </p>
      <div className="flex w-full flex-wrap items-center gap-3 sm:w-auto">
        {action.kind === "link" ? (
          <Link
            href={action.href as Route}
            aria-describedby={hintId}
            className="ss-btn w-full sm:w-auto"
          >
            {action.icon}
            {action.label}
          </Link>
        ) : (
          <button
            type="button"
            onClick={action.busy ? undefined : action.onClick}
            disabled={action.disabled}
            aria-disabled={action.busy || undefined}
            aria-describedby={hintId}
            className="ss-btn w-full sm:w-auto"
          >
            {action.busy ? (
              <Loader2
                aria-hidden="true"
                className="h-4 w-4 animate-spin motion-reduce:animate-none"
              />
            ) : (
              action.icon
            )}
            {action.label}
          </button>
        )}
        {children}
      </div>
    </div>
  );
}
