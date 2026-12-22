"use client";

import { useId } from "react";
import { MAX_BUILD_ASSETS_PER_SIDE } from "@/lib/trade-impact/proposal-url";
import { LeagueAssetPicker } from "./league-asset-picker";
import { LeagueSide } from "./league-side";
import { LeagueTeamSelect } from "./league-team-select";
import { addedKeys } from "./league-trade-assets";
import type { LeagueTrade } from "./use-league-trade";

/** Both halves of a league trade, and the drawer that fills them. */
export function LeagueTradeSides({
  trade,
  canAddPicks,
}: {
  trade: LeagueTrade;
  /** False where the league trades no picks. */
  canAddPicks: boolean;
}) {
  const baseId = useId();
  const { myTeam, theirTeam, picker, assetsOf, teamOf } = trade;

  return (
    <>
      <div className="flex flex-col lg:flex-row">
        <LeagueSide
          side="out"
          headingId={`${baseId}-out-heading`}
          team={myTeam}
          assets={trade.outgoing}
          total={trade.valueOut}
          canAddPicks={canAddPicks && (myTeam?.picks.length ?? 0) > 0}
          controls={<p className="text-sm text-ink-muted">{myTeam?.teamName}</p>}
          onAdd={(kind) => trade.openPicker("out", kind)}
          onRemove={(key, label) => trade.removeAsset("out", key, label)}
        />

        <LeagueSide
          side="in"
          headingId={`${baseId}-in-heading`}
          team={theirTeam}
          assets={trade.incoming}
          total={trade.valueIn}
          canAddPicks={canAddPicks && (theirTeam?.picks.length ?? 0) > 0}
          controls={
            <LeagueTeamSelect
              id={`${baseId}-team`}
              label="Trading with"
              teams={trade.otherTeams}
              value={trade.theirRosterId}
              onChange={trade.changeTheirTeam}
            />
          }
          onAdd={(kind) => trade.openPicker("in", kind)}
          onRemove={(key, label) => trade.removeAsset("in", key, label)}
        />
      </div>

      {/* Keyed so opening the other side or kind starts with an empty filter. */}
      {picker && (
        <LeagueAssetPicker
          key={`${picker.side}-${picker.kind}`}
          side={picker.side}
          kind={picker.kind}
          team={teamOf(picker.side)}
          added={addedKeys(teamOf(picker.side), assetsOf(picker.side))}
          atCap={assetsOf(picker.side).length >= MAX_BUILD_ASSETS_PER_SIDE}
          onClose={trade.closePicker}
          onAdd={(asset, label) => trade.addAsset(picker.side, asset, label)}
          onRemove={(key, label) => trade.removeAsset(picker.side, key, label)}
        />
      )}
    </>
  );
}
