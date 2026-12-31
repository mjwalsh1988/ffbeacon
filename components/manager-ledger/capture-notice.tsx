import { Suspense } from "react";

/**
 * One line above the ledger when the league's newest moves are not in: the last
 * request for them failed, or this view's is still running. Nothing otherwise.
 *
 * The status region is on the page from the first paint. On a view that waited
 * for the request the line streams into it, which is what makes a screen reader
 * announce it. A warm view has its answer at once.
 */
export function CaptureNotice({ movesStored }: { movesStored: Promise<boolean> }) {
  return (
    <div role="status">
      <Suspense fallback={null}>
        <CaptureNoticeLine movesStored={movesStored} />
      </Suspense>
    </div>
  );
}

async function CaptureNoticeLine({ movesStored }: { movesStored: Promise<boolean> }) {
  if (await movesStored) return null;
  return (
    <p className="mb-6 max-w-2xl border-t border-line pt-3 text-sm leading-relaxed text-ink">
      The newest moves in this league could not be brought in yet, so nothing new has been
      graded. Check back in about 15 minutes.
    </p>
  );
}
