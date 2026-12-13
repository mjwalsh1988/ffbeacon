/**
 * Team Anthem: a band on the player page that flows the player's NFL team
 * brand colors (from the nfl_teams table, so they stay data-driven inline
 * values) behind the team's crowd chant. Two animated layers (a flowing sweep
 * and drifting spotlights), a passing sheen, and the team's own crest tilted
 * to the right of the chant. The owner asked for this to stay animated when
 * the rest of the site went flat. The chant sits on a dark plate with light
 * text, so it stays readable over any team color in both editions. All motion
 * halts under prefers-reduced-motion (see globals.css .team-anthem*). Purely
 * presentational, so it renders on the server.
 */

import type { CSSProperties } from "react";
import { Megaphone } from "lucide-react";
import { nflTeamLogoUrl } from "@/components/nfl-team-logo";
import type { NflTeamRow } from "@/lib/player-profile";

export function TeamAnthem({ team }: { team: NflTeamRow }) {
  // The crest watermark. Decorative: the team is named in the section label,
  // in the plate under the chant, and again in the hero's team tag, so the
  // image carries no meaning of its own. nflTeamLogoUrl validates the code,
  // so a stored string can never choose the path.
  const crest = nflTeamLogoUrl(team.abbreviation);
  // Custom properties feed both animated color layers in globals.css.
  const colorStyle = {
    "--anthem-c1": team.primary_color,
    "--anthem-c2": team.secondary_color,
    "--anthem-c3": team.tertiary_color,
  } as CSSProperties;

  const swatches: { label: string; color: string }[] = [
    { label: "primary", color: team.primary_color },
    { label: "secondary", color: team.secondary_color },
    { label: "tertiary", color: team.tertiary_color },
  ];

  return (
    <section
      aria-label={`${team.name} team chant: ${team.chant}`}
      style={colorStyle}
      className="team-anthem relative isolate overflow-hidden border border-line"
    >
      {/* 1. Base flowing team-color sweep. */}
      <div aria-hidden="true" className="team-anthem-sweep absolute inset-0" />
      {/* 2. Drifting, pulsing team-color spotlights. */}
      <div aria-hidden="true" className="team-anthem-glow absolute inset-0" />
      {/* 3. The team crest, tilted in the open space to the right of the
             chant. Decorative. */}
      {crest && (
        // External CDN image; next/image buys nothing for a fixed-size
        // decorative layer.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={crest}
          alt=""
          aria-hidden="true"
          width={200}
          height={200}
          decoding="async"
          loading="lazy"
          className="team-anthem-crest pointer-events-none absolute right-10 top-1/2 h-[145px] w-[145px] -translate-y-1/2 -rotate-[14deg] select-none object-contain sm:right-[4.5rem] sm:h-[170px] sm:w-[170px]"
        />
      )}
      {/* 4. Soft corner shade for framing. */}
      <div
        aria-hidden="true"
        className="team-anthem-vignette pointer-events-none absolute inset-0"
      />

      <div className="relative flex items-center justify-between gap-4 p-4">
        {/* A dark plate keeps the chant legible over any team color. It is
            only as wide as the chant, so the crest shows beside it. */}
        <div className="band team-anthem-plate min-w-0 max-w-full px-4 py-3">
          <p className="ss-label flex items-center gap-2 text-ink-muted">
            <Megaphone aria-hidden="true" className="h-3.5 w-3.5" />
            Team chant
          </p>
          <p className="ss-display mt-1 truncate text-2xl sm:text-3xl">
            {team.chant}
          </p>
          <p className="mt-1 text-sm text-ink-muted">{team.name}</p>
        </div>

        {/* The three team colors as swatches. Decorative: the colors carry no
            meaning a reader needs beyond the team name. */}
        <ul aria-hidden="true" className="flex shrink-0 flex-col gap-2">
          {swatches.map((s) => (
            <li
              key={s.label}
              className="h-4 w-9 border border-on-violet/60"
              style={{ backgroundColor: s.color }}
            />
          ))}
        </ul>
      </div>
    </section>
  );
}
