/**
 * The one way either trade builder announces something. Always rendered, even
 * when empty, because a live region added to the page together with its first
 * message is not announced reliably.
 *
 * role="status" brings an implicit aria-atomic, so the whole sentence is read
 * when only part of it changed.
 */
export function BuilderLiveRegion({ message }: { message: string }) {
  return (
    <p role="status" aria-live="polite" className="sr-only">
      {message}
    </p>
  );
}
