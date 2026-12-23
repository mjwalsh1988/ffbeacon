/**
 * The Beacon Plus mark after a menu row's label. The words around the visible
 * "Plus" are for screen readers, so the row is read as one name.
 */
import type { NavPlusMark } from "@/lib/nav-types";

export function NavMark({ mark }: { mark: NavPlusMark }) {
  const feature = mark === "plus-feature";
  return (
    <>
      <span className="sr-only">{feature ? ", Beacon " : ", included with your Beacon "}</span>
      <span className={feature ? "ss-tag ss-tag-lamp ml-2" : "ss-tag ml-2"}>Plus</span>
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
