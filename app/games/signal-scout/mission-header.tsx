/**
 * The header a round runs under, in place of the page masthead.
 *
 * The masthead explains what Signal Scout is, which is the wrong thing to read
 * while a round is live, so the game takes it away (see `masthead` in
 * signal-scout-client.tsx). Something has to stand where it stood: this is the
 * page's h1 for as long as a round is on screen, and it says where you are in
 * the round rather than what the game is.
 *
 * Presentational server component.
 */

import { Radar, FileCheck2 } from "lucide-react";

const VARIANTS = {
  active: {
    icon: Radar,
    eyebrow: "Mission active",
    title: "The signal is live",
    body: "Read the file, buy only the hints you need, and name the player before the score runs out.",
  },
  complete: {
    icon: FileCheck2,
    eyebrow: "Mission report",
    title: "Round complete",
    body: "The file is unredacted below. Start another round whenever you are ready.",
  },
} as const;

export function MissionHeader({ variant }: { variant: keyof typeof VARIANTS }) {
  const v = VARIANTS[variant];
  const Icon = v.icon;
  return (
    <header className="border-t-[6px] border-line pt-4 sm:pt-5">
      <div className="flex items-start gap-3 sm:items-center sm:gap-4">
        <span aria-hidden="true" className="flex h-11 w-11 shrink-0 items-center justify-center text-accent sm:h-12 sm:w-12">
          <Icon className="h-8 w-8" />
        </span>
        <div className="min-w-0">
          <p className="ss-kicker">{v.eyebrow}</p>
          <h1 className="ss-display mt-1 text-[clamp(44px,6vw,84px)]">{v.title}</h1>
          <p className="mt-2 max-w-2xl text-base text-ink-muted">{v.body}</p>
        </div>
      </div>
    </header>
  );
}
