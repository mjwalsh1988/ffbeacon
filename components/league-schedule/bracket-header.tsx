import { ArrowDown, ListOrdered, Trophy, type LucideIcon } from "lucide-react";
import type { BracketStyle } from "@/lib/league-schedule/bracket";
import { TITLE } from "./bracket-shared";

/**
 * The head of one bracket. The championship is a band with a lamp square; a
 * losers bracket is a dashed rule with an ink square. Server component.
 */

const RULE: Record<BracketStyle, string> = {
  championship: "The winner of each game moves on. The winner of the final is the champion.",
  toilet: "The lower score moves on. The last team left finishes last.",
  consolation: "The higher score moves on. These games decide places below the playoff field.",
};

const KICKER: Record<BracketStyle, string> = {
  championship: "Playing for the title",
  toilet: "Playing to avoid last place",
  consolation: "Playing for places",
};

const ICON: Record<BracketStyle, LucideIcon> = {
  championship: Trophy,
  toilet: ArrowDown,
  consolation: ListOrdered,
};

export function BracketHeader({ id, style }: { id: string; style: BracketStyle }) {
  const championship = style === "championship";
  const Icon = ICON[style];
  return (
    <header
      className={`flex flex-col items-start gap-4 p-5 sm:flex-row sm:p-8 ${championship ? "band" : "border-2 border-dashed border-line"}`}
    >
      <span
        aria-hidden="true"
        className={`flex h-14 w-14 shrink-0 items-center justify-center ${championship ? "bg-lamp text-on-lamp" : "bg-ink text-ground"}`}
      >
        <Icon className="h-7 w-7" />
      </span>
      <div className="min-w-0">
        <p className="ss-kicker">{KICKER[style]}</p>
        <h2 id={`${id}-title`} className="ss-display mt-2 break-words text-[36px] text-ink sm:text-[56px]">
          {TITLE[style]}
        </h2>
        <p className="mt-3 max-w-[65ch] text-[15px] leading-relaxed text-ink-muted">{RULE[style]}</p>
      </div>
    </header>
  );
}
