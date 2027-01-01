"use client";

import { useEffect, useId, useRef } from "react";

export interface ActingBannerProps {
  teamName: string;
  /** The overall pick being filled or changed. */
  pickNo: number;
  /** "2.06" when the owner is changing a made pick, otherwise null. */
  changingLabel?: string | null;
  /**
   * True for an empty team with Wait on. Picking mode starts by itself, focus
   * does not move and there is nothing to cancel.
   */
  automatic: boolean;
  /** Only used by hand. The shell puts focus back on "Room controls". */
  onCancel: () => void;
}

export function ActingBanner({ teamName, pickNo, changingLabel = null, automatic, onCancel }: ActingBannerProps) {
  const headingId = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (!automatic) headingRef.current?.focus();
  }, [automatic, pickNo, changingLabel]);

  return (
    <section aria-labelledby={headingId} className="band border-l-8 border-lamp p-4">
      <h3 id={headingId} ref={headingRef} tabIndex={-1} className="ss-display break-words text-2xl text-ink">
        {changingLabel ? `New player for pick ${changingLabel}` : `Picking for ${teamName}`}
      </h3>
      <p className="mt-1 text-sm text-ink-muted">{`Pick ${pickNo} overall. Choose from the list.`}</p>
      {!automatic && (
        <button type="button" className="ss-btn ss-btn-outline ss-btn-sm mt-3" onClick={onCancel}>
          Cancel
        </button>
      )}
    </section>
  );
}
