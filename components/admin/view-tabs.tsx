import Link from "next/link";

/**
 * Server-rendered, no-JS tab strip. Each tab is a link that swaps a `view`
 * search param while preserving the rest of the query string, so toggling a tab
 * is a normal navigation that survives the GET-form filters on the page (the
 * active tab is encoded in the URL, not client state). aria-current marks the
 * active tab for assistive tech. Each tab is a square, outlined segment; the active one is filled.
 */

export type ViewTab = { key: string; label: string; href: string };

export function ViewTabs({
  tabs,
  current,
  label,
}: {
  tabs: ViewTab[];
  current: string;
  label: string;
}) {
  return (
    <nav aria-label={label} className="ss-rule-section">
      <ul role="list" className="flex flex-wrap pt-3">
        {tabs.map((t, i) => {
          const active = t.key === current;
          return (
            <li key={t.key} className="flex">
              <Link
                href={t.href}
                aria-current={active ? "page" : undefined}
                className={`ss-seg${i > 0 ? " -ml-0.5" : ""}`}
              >
                {t.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
