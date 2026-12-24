/**
 * The Beacon Plus mark after a menu row's label. The words around the visible
 * "Plus" are for screen readers, so the row is read as one name.
 */
import type { NavPlusMark } from "@/lib/nav-types";

/** Under the label and narrow, for a phone tab about 43 px wide inside. */
const COMPACT = "mx-auto mt-0.5 block w-fit px-[3px]";

export function NavMark({ mark, compact = false }: { mark: NavPlusMark; compact?: boolean }) {
  const feature = mark === "plus-feature";
  const place = compact ? COMPACT : "ml-2";
  return (
    <>
      <span className="sr-only">{feature ? ", Beacon " : ", included with your Beacon "}</span>
      <span className={`ss-tag ${feature ? "ss-tag-lamp " : ""}${place}`}>Plus</span>
      {feature && <span className="sr-only"> feature</span>}
    </>
  );
}

/** A label with its mark, or the bare label when the row has none. */
export function NavLabel({ label, mark }: { label: string; mark?: NavPlusMark }) {
  if (!mark) return <>{label}</>;
  return (
    <span className="inline-flex items-center">
      {label}
      <NavMark mark={mark} />
    </span>
  );
}
