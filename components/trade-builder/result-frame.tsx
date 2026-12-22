import type { ReactNode, Ref } from "react";

export interface ResultFrameProps {
  /** Accessible name of the region. */
  label: string;
  /** For moving focus here when a result arrives. */
  ref?: Ref<HTMLDivElement>;
  /** For a link that points at the result. */
  id?: string;
  children?: ReactNode;
}

/**
 * The labeled region a result renders in. Focusable from script only. It is
 * not a live region, which would read the whole result at once: the wrapper
 * moves focus here and announces a short summary through BuilderLiveRegion.
 */
export function ResultFrame({ label, ref, id, children }: ResultFrameProps) {
  return (
    <div
      ref={ref}
      id={id}
      tabIndex={-1}
      role="region"
      aria-label={label}
      className="scroll-mt-24 outline-none"
    >
      {children}
    </div>
  );
}
