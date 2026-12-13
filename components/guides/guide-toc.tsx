/**
 * A guide's contents list: every section of the page, in order, as anchor links.
 *
 * It lives in the guide rail, so on a long page you can see the shape of what
 * you are reading and jump into it. The numbers are decorative; the count beside
 * a label is not, which is why it is inside the link text rather than pinned to
 * the side where it would read as a separate control.
 *
 * Presentational server component.
 */

export type GuideTocItem = {
  /** The id of the heading this points at. */
  id: string;
  label: string;
  /** How many entries the section holds, where that is worth knowing. */
  count?: number;
};

export function GuideToc({
  items,
  heading = "On this page",
  headingId = "guide-toc-heading",
}: {
  items: GuideTocItem[];
  heading?: string;
  headingId?: string;
}) {
  if (items.length === 0) return null;
  return (
    <nav aria-labelledby={headingId}>
      <h2
        id={headingId}
        className="ss-label border-b border-line-soft pb-2 font-semibold text-ink"
      >
        {heading}
      </h2>
      <ol role="list">
        {items.map((item, index) => (
          <li key={item.id} className="border-b border-line-soft last:border-b-0">
            <a
              href={`#${item.id}`}
              className="flex min-h-11 items-center gap-3 px-1 py-3 text-[16px] font-medium hover:bg-wash"
            >
              <span aria-hidden="true" className="ss-fig text-xs text-ink-subtle">
                {String(index + 1).padStart(2, "0")}
              </span>
              <span className="min-w-0 flex-1">
                {item.label}
                {item.count != null && (
                  <span className="ml-1.5 text-xs text-ink-subtle">({item.count})</span>
                )}
              </span>
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}
