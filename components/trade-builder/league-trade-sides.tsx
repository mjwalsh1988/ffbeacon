"use client";

import { useId } from "react";
import { MAX_BUILD_ASSETS_PER_SIDE } from "@/lib/trade-impact/proposal-url";
import { LeagueAssetPicker } from "./league-asset-picker";
import { LeagueSide } from "./league-side";
import { LeagueTeamSelect } from "./league-team-select";
import { addedKeys, assetKey, type LeagueSide as Side } from "./league-trade-assets";
import { useFocusAfterRemove } from "./use-focus-after-remove";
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
  const focusAfterRemove = useFocusAfterRemove(trade.incoming, trade.outgoing);

  // Only the rows move focus. A removal inside the drawer leaves it there.
  function removeFromRow(side: Side, key: string, label: string) {
    focusAfterRemove(
      `${baseId}-${side}-heading`,
      assetsOf(side).findIndex((a) => assetKey(a) === key),
    );
    trade.removeAsset(side, key, label);
  }

  return (
    <>
      {/* Two short lists of names, so they fit side by side from a tablet up.
          The five rows are the ones SideGroup lines its parts up on. */}
      <div className="flex flex-col md:grid md:grid-cols-2 md:[grid-template-rows:repeat(5,auto)]">
        <LeagueSide
          side="out"
          headingId={`${baseId}-out-heading`}
          team={myTeam}
          assets={trade.outgoing}
          total={trade.valueOut}
          canAddPicks={canAddPicks && (myTeam?.picks.length ?? 0) > 0}
          controls={
            myTeam && (
              <>
                {/* Not "Your team": the calculator's own team select above
                    this pair already carries that label. */}
                <p className="ss-field-label">Sending from</p>
                <p className="flex min-h-12 items-center text-[17px] font-bold text-ink">
                  <span className="min-w-0 break-words">{myTeam.teamName}</span>
                </p>
              </>
            )
          }
          onAdd={(kind) => trade.openPicker("out", kind)}
          onRemove={(key, label) => removeFromRow("out", key, label)}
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
              hint="Changing the team clears what you receive."
              teams={trade.otherTeams}
              value={trade.theirRosterId}
              onChange={trade.changeTheirTeam}
            />
          }
          onAdd={(kind) => trade.openPicker("in", kind)}
          onRemove={(key, label) => removeFromRow("in", key, label)}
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
