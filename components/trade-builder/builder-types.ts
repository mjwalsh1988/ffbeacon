import type { PickSlot } from "@/lib/trade-impact/types";

/** One player, with every figure the rows and the totals need. */
export type BuilderPlayer = {
  playerId: string;
  name: string;
  position: string;
  team: string | null;
  value: number;
  /**
   * True for a defender the builder offers while the IDP switch is on (plan
   * R-5): no value source prices him, so the page says "No market value" in
   * words rather than printing a 0 that reads like a valuation.
   */
  noValue?: boolean;
  /** Projected points per week in this league's scoring. Null = unpublished. */
  projPoints: number | null;
};

/**
 * One tradeable pick, already placed and priced by lib/trade-finder-data.ts.
 *
 * `originalRosterId` is part of the identity, not decoration. A roster in a real
 * league holds nine different 2027 1sts, each landing wherever its ORIGINAL team
 * finishes and each therefore worth a different amount. Keyed on season and
 * round alone they are one asset: the picker offered one, eight could not be
 * traded, and the one that showed answered for all of them.
 */
export type BuilderPick = {
  season: number;
  round: number;
  pickPosition: PickSlot;
  originalRosterId: number;
  isOwnPick: boolean;
  originalOwnerHandle: string | null;
  originalTeamName: string | null;
  /** True when the pool is a projected finish rather than a published order. */
  positionEstimated: boolean;
  /** Full plain-text label. Used where there is no room to render the parts. */
  label: string;
  value: number;
  /** True for a pick no source prices (round 5 and later): "No market value". */
  noValue?: boolean;
};

export type BuilderTeam = {
  rosterId: number;
  teamName: string;
  ownerHandle: string | null;
  players: BuilderPlayer[];
  picks: BuilderPick[];
};
