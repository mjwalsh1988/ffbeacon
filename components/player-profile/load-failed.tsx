/** What a profile section says when its read failed, never "there is none". No
 * live region: it is there when the section arrives, under the section heading. */
export function LoadFailed({ what }: { what: string }) {
  return (
    <p className="text-sm leading-relaxed text-ink-muted">
      {what} could not be loaded just now. Reload the page to try again.
    </p>
  );
}
