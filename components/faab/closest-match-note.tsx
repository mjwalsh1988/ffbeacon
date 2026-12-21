import type { FreeAgentsValueBoard } from "@/app/tools/faab/actions";

/**
 * One plain sentence, shown only when the free agent list and the bid read a
 * closest-match board rather than the league's own scoring (spec CK-T233
 * step 5). Nothing at all for an exact match or for a league with no board.
 * Words only, no color signal.
 */
export function ClosestMatchNote({
  board,
  className,
}: {
  board: FreeAgentsValueBoard | null;
  className?: string;
}) {
  if (!board?.closestMatch) return null;
  return (
    <p className={className ?? "mt-2 text-base leading-normal text-ink-muted"}>
      {`This league uses scoring that ${board.sourceDisplay} does not publish values for. Player values here use the closest match, ${board.formatDisplay}.`}
    </p>
  );
}
