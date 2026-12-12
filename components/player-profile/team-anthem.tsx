/**
 * Team Anthem: a flat band on the player page in the player's NFL team brand
 * colors (from the nfl_teams table, so they stay data-driven inline values),
 * carrying the team's crowd chant. The primary color fills the band, the
 * secondary and tertiary colors are solid stripes along its lower edge, and the
 * team's own crest sits tilted at low strength to the right. The chant sits on a
 * plate in the page's own ground and ink colors, so it stays readable no matter
 * how light a team color is. Nothing moves and nothing is a gradient (see
 * globals.css .team-anthem*). Purely presentational, so it renders on the
 * server.
 */

import type { CSSProperties } from "react";
import { nflTeamLogoUrl } from "@/components/nfl-team-logo";
import type { NflTeamRow } from "@/lib/player-profile";

export function TeamAnthem({ team }: { team: NflTeamRow }) {
  // The crest watermark. Decorative: the team is named in the section label,
  // in the plate under the chant, and again in the hero's team tag, so the
  // image carries no meaning of its own. nflTeamLogoUrl validates the code,
  // so a stored string can never choose the path.
  const crest = nflTeamLogoUrl(team.abbreviation);
  // Custom properties feed the flat color layers in globals.css.
  const colorStyle = {
    "--anthem-c1": team.primary_color,
    "--anthem-c2": team.secondary_color,
    "--anthem-c3": team.tertiary_color,
  } as CSSProperties;

  return (
    <section
      aria-label={`${team.name} team chant: ${team.chant}`}
      style={colorStyle}
      className="team-anthem team-anthem-sweep relative isolate overflow-hidden border-2 border-line"
    >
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
          className="team-anthem-crest pointer-events-none absolute right-6 top-1/2 h-[145px] w-[145px] -translate-y-1/2 -rotate-[14deg] select-none object-contain sm:right-[4.5rem] sm:h-[170px] sm:w-[170px]"
        />
      )}

      <div className="relative px-5 py-4">
        {/* A plate in the page's own colors keeps the chant legible over any
            team color. */}
        <div className="min-w-0 max-w-full border-2 border-line bg-ground px-4 py-2.5 text-ink">
          <p className="ss-label text-ink-muted">Team chant</p>
          <p className="ss-display mt-1 truncate text-2xl sm:text-3xl">
            {team.chant}
          </p>
          <p className="mt-0.5 text-sm text-ink-muted">{team.name}</p>
        </div>
      </div>

      {/* The team's other two colors as solid stripes. Decorative. */}
      <div aria-hidden="true" className="team-anthem-stripe-2 h-2" />
      <div aria-hidden="true" className="team-anthem-stripe-3 h-2" />
    </section>
  );
}
