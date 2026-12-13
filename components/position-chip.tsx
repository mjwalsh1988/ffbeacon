import { positionNoun } from "@/lib/site";
import { positionColorKey } from "@/lib/on-the-clock/position-colors";

/**
 * A square position tag (Signal Sheet). Positions differ by fill or border as
 * well as by letters, so the tag reads without color: QB ink, RB violet, WR
 * plain outline, TE lamp, K and DEF dashed, DL double, LB dotted, DB wash.
 * An unknown position is a plain outline.
 *
 * The code is ONE real text node, read by everyone, and only the missing
 * words ride beside it as sr-only inside the same element (the Lineups rule):
 * an aria-hidden code with an sr-only twin goes silent when a screen reader
 * follows the pointer onto it. normal-case keeps the noun from being exposed
 * in capitals and read as an initialism.
 */
const TAG_BY_KEY: Record<string, string> = {
  QB: "ss-tag-ink",
  RB: "ss-tag-violet",
  WR: "",
  TE: "ss-tag-lamp",
  K: "ss-tag-dashed",
  DEF: "ss-tag-dashed",
  DL: "ss-tag-double",
  LB: "ss-tag-dotted",
  DB: "ss-tag-wash",
};

export function PositionChip({
  position,
  className = "",
  spoken = "parens",
}: {
  position: string | null | undefined;
  className?: string;
  /** How the spelled-out noun rides beside the code: in parentheses (the
   *  default), as bare words (the player page's defender masthead, whose
   *  page text is fixed), or not at all (that page's offense masthead). */
  spoken?: "parens" | "plain" | "none";
}) {
  if (!position) return null;
  const key = positionColorKey(position);
  const tone = key ? (TAG_BY_KEY[String(key).toUpperCase()] ?? "") : "";
  const noun = positionNoun(position);
  return (
    <span className={`ss-tag shrink-0 uppercase ${tone} ${className}`}>
      {position.toUpperCase()}
      {spoken !== "none" && noun && noun.toUpperCase() !== position.toUpperCase() ? (
        <span className="sr-only normal-case">
          {spoken === "plain" ? ` ${noun}` : ` (${noun})`}
        </span>
      ) : null}
    </span>
  );
}
