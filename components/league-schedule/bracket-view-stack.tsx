import type { ReactNode } from "react";

/**
 * The bracket view's two blocks in their reading order: the brackets first,
 * the finishing places after them. Server component.
 */
export function BracketViewStack({
  bracket,
  standings,
}: {
  bracket: ReactNode;
  standings: ReactNode;
}) {
  return (
    <div className="space-y-12">
      {bracket}
      {standings}
    </div>
  );
}
