import type { ReactNode } from "react";
import { ArrowDownLeft, ArrowUpRight } from "lucide-react";
import type { BuilderTeam } from "@/components/trade-ideas/trade-builder";
import { MAX_BUILD_ASSETS_PER_SIDE } from "@/lib/trade-impact/proposal-url";
import type { BuildAsset } from "@/lib/trade-impact/types";
import { LeagueAddButton } from "./league-add-button";
import { LeagueAssetRow } from "./league-asset-row";
import {
  assetKey,
  fmtValue,
  resolveAsset,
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
  total,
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
  total: number;
  canAddPicks: boolean;
  /** The team name, or the select that chooses the team. */
  controls: ReactNode;
  onAdd: (kind: PickerKind) => void;
  onRemove: (key: string, label: string) => void;
}) {
  const incoming = side === "in";
  const Icon = incoming ? ArrowDownLeft : ArrowUpRight;
  const atCap = assets.length >= MAX_BUILD_ASSETS_PER_SIDE;
  const reason = atCap ? CAP_REASON : null;

  return (
    <SideGroup
      headingId={headingId}
      heading={incoming ? "You receive" : "You send"}
      tone={incoming ? "ink" : "violet"}
      marker={<Icon className="h-4 w-4" />}
      placement={incoming ? "second" : "first"}
      controls={controls}
      listLabel={incoming ? "Assets you receive" : "Assets you send"}
      emptyText="Nothing here yet."
      isEmpty={assets.length === 0}
      footer={
        <>
          <p className="border-t border-line-soft pt-3 text-xs font-semibold text-ink-muted">
            Total value {fmtValue(total)}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <LeagueAddButton label="Add player" reason={reason} onClick={() => onAdd("player")} />
            {canAddPicks && (
              <LeagueAddButton
                label="Add draft pick"
                reason={reason}
                onClick={() => onAdd("pick")}
              />
            )}
          </div>
          {/* A real sentence as well as the button's name: a disabled button
              leaves the tab order, so its name may never be read. */}
          {atCap && <p className="mt-2 text-xs text-ink-muted">{CAP_REASON}</p>}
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
