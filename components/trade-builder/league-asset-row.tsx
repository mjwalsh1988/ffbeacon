import { PickTag } from "@/components/trade-ideas/pick-tag";
import type { BuilderPick, BuilderPlayer } from "@/components/trade-ideas/trade-builder";
import type { BuildAsset } from "@/lib/trade-impact/types";
import { AssetRow } from "./asset-row";
import { fmtValue, type LeagueSide } from "./league-trade-assets";
import { projPointsLabel } from "@/lib/trade-finder/points-label";

/**
 * One league asset in the shared row. An asset the team no longer holds keeps a
 * row that says so, because a link can outlive a roster.
 */
export function LeagueAssetRow({
  side,
  asset,
  found,
  onRemove,
  removeGroup,
}: {
  side: LeagueSide;
  asset: BuildAsset;
  found: BuilderPlayer | BuilderPick | null;
  onRemove: () => void;
  removeGroup: string;
}) {
  const sideWords = side === "in" ? "what you receive" : "what you send";

  if (found === null) {
    return (
      <AssetRow
        label={
          asset.kind === "player"
            ? "A player in this link"
            : `The ${asset.season} round ${asset.round} pick`
        }
        notes={[
          {
            text: "No longer held by that team, so it is not counted in the total.",
            tone: "danger",
          },
        ]}
        removeLabel={`Remove this asset from ${sideWords}`}
        onRemove={onRemove}
        removeGroup={removeGroup}
      />
    );
  }

  if (!("name" in found)) {
    return (
      <AssetRow
        label={
          <PickTag pick={found} estimated={found.positionEstimated} className="font-normal" />
        }
        detail={
          found.noValue
            ? "Draft pick, No market value"
            : `Draft pick, value ${fmtValue(found.value)}`
        }
        removeLabel={`Remove ${found.label} from ${sideWords}`}
        onRemove={onRemove}
        removeGroup={removeGroup}
      />
    );
  }

  const identity = [found.position, found.team].filter(Boolean).join(", ");
  const figures = [
    found.noValue ? "No market value" : `value ${fmtValue(found.value)}`,
    found.projPoints !== null ? projPointsLabel(found.projPoints) : null,
  ]
    .filter(Boolean)
    .join(", ");

  return (
    <AssetRow
      label={found.name}
      detail={`${identity ? `${identity}. ` : ""}${figures}`}
      removeLabel={`Remove ${found.name} from ${sideWords}`}
      onRemove={onRemove}
      removeGroup={removeGroup}
    />
  );
}
