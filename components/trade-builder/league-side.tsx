import type { ReactNode } from "react";
import { ArrowDownLeft, ArrowUpRight } from "lucide-react";
import type { BuilderTeam } from "./builder-types";
import { MAX_BUILD_ASSETS_PER_SIDE } from "@/lib/trade-impact/proposal-url";
import type { BuildAsset } from "@/lib/trade-impact/types";
import { LeagueAddButton } from "./league-add-button";
import { LeagueAssetRow } from "./league-asset-row";
import {
  assetKey,
  fmtValue,
  hasNoPrice,
  notCountedNote,
  resolveAsset,
  sideSum,
  type SideSum,
  type LeagueSide as Side,
  type PickerKind,
} from "./league-trade-assets";
import { SideGroup } from "./side-group";

const CAP_REASON = `${MAX_BUILD_ASSETS_PER_SIDE} assets is the most one side can hold. Remove one to add another.`;

/** What you send, or what you receive, in the shared side group. */
export function LeagueSide({
  side,
  headingId,
  team,
  assets,
  canAddPicks,
  controls,
  onAdd,
  onRemove,
}: {
  side: Side;
  headingId: string;
  /** The team that owns this side's assets. */
  team: BuilderTeam | null;
  assets: BuildAsset[];
  /** Not read here: the total is added up from the assets, which also says how
   * many had no price. */
  total: number | SideSum;
  canAddPicks: boolean;
  /** The team name, or the select that chooses the team. */
  controls: ReactNode;
  onAdd: (kind: PickerKind) => void;
  onRemove: (key: string, label: string) => void;
}) {
  const incoming = side === "in";
  const Icon = incoming ? ArrowDownLeft : ArrowUpRight;
  const atCap = assets.length >= MAX_BUILD_ASSETS_PER_SIDE;
  const capId = `${headingId}-cap`;
  const reasonId = atCap ? capId : null;
  const sum = sideSum(team, assets);
  const note = notCountedNote(sum);

  return (
    <SideGroup
      headingId={headingId}
      heading={incoming ? "You receive" : "You send"}
      tone={incoming ? "ink" : "violet"}
      marker={<Icon className="h-4 w-4" />}
      placement={incoming ? "second" : "first"}
      splitAt="md"
      controls={controls}
      listLabel={incoming ? "Assets you receive" : "Assets you send"}
      emptyText="Nothing here yet."
      isEmpty={assets.length === 0}
      summary={
        <>
          <p className="border-t border-line-soft pt-3 text-xs font-semibold text-ink-muted">
            {hasNoPrice(sum) ? "Total value: No market value" : `Total value ${fmtValue(sum.total)}`}
          </p>
          {note && <p className="mt-1 text-xs text-ink-muted">{note}</p>}
        </>
      }
      footer={
        <>
          <div className="flex flex-wrap gap-2">
            <LeagueAddButton label="Add player" reasonId={reasonId} onClick={() => onAdd("player")} />
            {canAddPicks && (
              <LeagueAddButton
                label="Add draft pick"
                reasonId={reasonId}
                onClick={() => onAdd("pick")}
              />
            )}
          </div>
          {atCap && (
            <p id={capId} className="mt-2 text-xs text-ink-muted">
              {CAP_REASON}
            </p>
          )}
        </>
      }
    >
      {assets.map((asset) => {
        const key = assetKey(asset);
        const found = resolveAsset(team, asset);
        const label =
          found === null ? "This asset" : "name" in found ? found.name : found.label;
        return (
          <LeagueAssetRow
            key={key}
            side={side}
            asset={asset}
            found={found}
            removeGroup={headingId}
            onRemove={() => onRemove(key, label)}
          />
        );
      })}
    </SideGroup>
  );
}
