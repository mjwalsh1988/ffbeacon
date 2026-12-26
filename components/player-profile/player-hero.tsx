/**
 * Player masthead. The page opens on the player's identity: a kicker, then the
 * name set at poster size in the display face, with the position, team,
 * status and depth-role tags and a square headshot beside it (a player who is
 * not playing shows his status in place of the role). Next come the
 * player's last three positional finishes for the active format's scoring. The
 * team crest appears twice: sharp inside the team tag, and as low-strength
 * texture in the top-right corner. A flat Team Anthem band in the team's colors
 * closes the block. Server component.
 */

import { MastheadCard } from "@/components/app-shell/masthead-card";
import { PlayerPortrait } from "@/components/player-profile/player-portrait";
import { NflTeamLogo, nflTeamLogoUrl } from "@/components/nfl-team-logo";
import { PositionChip } from "@/components/position-chip";
import { TeamAnthem } from "@/components/player-profile/team-anthem";
import { LastThreeFinishes } from "@/components/player-profile/positional-finishes";
import { RoleBadge } from "@/components/player-profile/role-badge";
import type {
  NflTeamRow,
  PlayerRow,
  PositionalFinish,
} from "@/lib/player-profile";

export function PlayerHero({
  player,
  sleeperId,
  scoringLabel,
  finishes,
  team,
  role,
  roleStatus,
  variant = "offense",
}: {
  player: PlayerRow;
  sleeperId: string | null;
  scoringLabel: string;
  /** Null when they could not be read. */
  finishes: Array<Pick<PositionalFinish, "season" | "finish"> & { scoring?: string }> | null;
  team: NflTeamRow | null;
  role: string | null;
  /** Shown in place of the role when he is not playing. */
  roleStatus: string | null;
  /** "defender" spells the position out for a screen reader, as bare words
   * after the code. An offense position is the code alone. */
  variant?: "offense" | "defender";
}) {
  const fullName =
    player.full_name ??
    `${player.first_name ?? ""} ${player.last_name ?? ""}`.trim();
  // The team's primary color is the flat band under the photo; a free agent or
  // an unmapped team gets no band.
  const teamColor = team?.primary_color;

  // The crest that sits in the masthead corner. Decorative: the team is named in
  // the tag below it and again in the anthem band, and nflTeamLogoUrl validates
  // the code rather than trusting a stored string.
  const crest = nflTeamLogoUrl(player.team);

  return (
    <MastheadCard labelledBy="player-masthead-title" className="relative">
      {crest && (
        // The crest hangs past the top-right corner, so it sits in a box that
        // clips it. Without the box it widens the page and the window scrolls
        // sideways.
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden"
        >
          {/* External CDN image; next/image buys nothing for a fixed-size
              decorative layer. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={crest}
            alt=""
            width={360}
            height={360}
            decoding="async"
            loading="lazy"
            className="player-hero-crest absolute -right-10 -top-8 h-[230px] w-[230px] -rotate-[10deg] select-none object-contain sm:h-[360px] sm:w-[360px]"
          />
        </div>
      )}

      <div className="relative">
        <p className="ss-kicker">Players</p>

        {/* Square headshot beside the identity; the Team Anthem band sits below.
            On a phone the name and tags sit to the right of a smaller photo. */}
        <div className="mt-4 flex items-center gap-4 sm:gap-8">
          <PlayerPortrait
            sleeperId={player.position === "DEF" ? null : sleeperId}
            name=""
            accentColor={teamColor}
            className="shrink-0"
          />

          <div className="min-w-0 flex-1 text-left">
            <div className="mb-3 flex flex-wrap items-center justify-start gap-2">
              <PositionChip
                position={player.position}
                spoken={variant === "defender" ? "plain" : "none"}
              />
              {player.team && (
                <span className="ss-tag inline-flex items-center gap-1.5">
                  <NflTeamLogo team={player.team} size={16} />
                  {player.team}
                </span>
              )}
              {player.status && player.status !== "active" && (
                <span className="ss-tag ss-tag-flare uppercase">
                  {player.status.replace(/_/g, " ")}
                </span>
              )}
              {role && <RoleBadge role={role} />}
              {roleStatus && (
                <span className="ss-tag ss-tag-flare max-w-full whitespace-normal leading-tight">
                  {roleStatus}
                </span>
              )}
            </div>

            <h1
              id="player-masthead-title"
              className="ss-display break-words text-[clamp(36px,5vw,60px)]"
            >
              {fullName}
            </h1>

            {/* Finishes sit in the identity column beside the photo at every
                breakpoint. */}
            <div className="mt-6">
              <p className="ss-kicker mb-2">
                Last 3 finishes
                <span className="ml-1.5 normal-case tracking-normal text-ink-subtle">
                  ({scoringLabel})
                </span>
              </p>
              <LastThreeFinishes
                position={player.position}
                finishes={finishes}
                compact
              />
            </div>
          </div>
        </div>

        {team && (
          <div className="mt-6">
            <TeamAnthem team={team} />
          </div>
        )}
      </div>
    </MastheadCard>
  );
}
