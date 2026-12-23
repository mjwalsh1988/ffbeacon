/** Why a graded trade shows a value for a pick that no longer exists. */
export function UsedPickNotice({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <p className="text-xs text-ink-subtle">
      {count === 1
        ? "This pick has been used. The grade uses its last value as a pick."
        : "These picks have been used. The grade uses their last value as picks."}
    </p>
  );
}
