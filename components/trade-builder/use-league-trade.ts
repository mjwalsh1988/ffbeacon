import { useCallback, useState } from "react";
import type { BuilderTeam } from "@/components/trade-ideas/trade-builder";
import { MAX_BUILD_ASSETS_PER_SIDE } from "@/lib/trade-impact/proposal-url";
import type { BuildAsset, TradeProposal } from "@/lib/trade-impact/types";
import {
  assetKey,
  sideTotal,
  totalsSentence,
  type LeagueSide as Side,
  type PickerKind,
} from "./league-trade-assets";

/**
 * The state and rules of a trade between two real rosters, shared by the Trade
 * Ideas build mode and the trade calculator's league mode.
 */
export function useLeagueTrade({
  teams,
  myRosterId: knownRosterId,
  initialProposal = null,
  onTradeChange,
}: {
  teams: BuilderTeam[];
  /** Null when the reader has to say which team is theirs. */
  myRosterId: number | null;
  initialProposal?: TradeProposal | null;
  /** Called on every real change to the trade, and not on a refused one. */
  onTradeChange?: () => void;
}) {
  const [chosenRosterId, setChosenRosterId] = useState<number | null>(null);
  const myRosterId = knownRosterId ?? chosenRosterId;
  const myTeam = teams.find((t) => t.rosterId === myRosterId) ?? null;
  const otherTeams = teams.filter((t) => t.rosterId !== myRosterId);

  const [theirRosterId, setTheirRosterId] = useState<number>(
    initialProposal?.theirRosterId ?? otherTeams[0]?.rosterId ?? -1,
  );
  const [incoming, setIncoming] = useState<BuildAsset[]>(initialProposal?.incoming ?? []);
  const [outgoing, setOutgoing] = useState<BuildAsset[]>(initialProposal?.outgoing ?? []);
  const [picker, setPicker] = useState<{ side: Side; kind: PickerKind } | null>(null);
  const [announcement, setAnnouncement] = useState("");

  // Stable on purpose: the drawer treats a new handler as a new dialog and would
  // pull focus out of the filter box while the reader types.
  const closePicker = useCallback(() => setPicker(null), []);

  const theirTeam = otherTeams.find((t) => t.rosterId === theirRosterId) ?? null;
  const teamOf = (side: Side) => (side === "in" ? theirTeam : myTeam);
  const assetsOf = (side: Side) => (side === "in" ? incoming : outgoing);

  const valueIn = sideTotal(theirTeam, incoming);
  const valueOut = sideTotal(myTeam, outgoing);

  function setSide(side: Side, next: BuildAsset[], prefix: string) {
    if (side === "in") setIncoming(next);
    else setOutgoing(next);
    const nextValue = sideTotal(teamOf(side), next);
    setAnnouncement(
      `${prefix} ${
        side === "in" ? totalsSentence(nextValue, valueOut) : totalsSentence(valueIn, nextValue)
      }`,
    );
    onTradeChange?.();
  }

  function addAsset(side: Side, asset: BuildAsset, label: string) {
    const current = assetsOf(side);
    if (current.length >= MAX_BUILD_ASSETS_PER_SIDE) return;
    const key = assetKey(asset);
    if ([...incoming, ...outgoing].some((a) => assetKey(a) === key)) return;
    setSide(
      side,
      [...current, asset],
      `${label} added to what you ${side === "in" ? "receive" : "send"}.`,
    );
  }

  function removeAsset(side: Side, key: string, label: string) {
    setSide(
      side,
      assetsOf(side).filter((a) => assetKey(a) !== key),
      `${label} removed from what you ${side === "in" ? "receive" : "send"}.`,
    );
  }

  function changeTheirTeam(rosterId: number) {
    const team = otherTeams.find((t) => t.rosterId === rosterId) ?? null;
    setTheirRosterId(rosterId);
    // What you receive belonged to the previous team, so the server would reject
    // it on the new one.
    setIncoming([]);
    setAnnouncement(
      `Trading with ${team?.teamName ?? "another team"}. What you receive has been cleared. ${totalsSentence(0, valueOut)}`,
    );
    onTradeChange?.();
  }

  /** Only for a reader whose team is not known. Starts the trade over. */
  function changeMyTeam(rosterId: number) {
    const mine = teams.find((t) => t.rosterId === rosterId);
    if (!mine) return;
    const others = teams.filter((t) => t.rosterId !== rosterId);
    const theirs = others.find((t) => t.rosterId === theirRosterId) ?? others[0] ?? null;
    const hadAssets = incoming.length + outgoing.length > 0;
    setChosenRosterId(rosterId);
    setTheirRosterId(theirs?.rosterId ?? -1);
    setIncoming([]);
    setOutgoing([]);
    setAnnouncement(
      [
        `Your team is ${mine.teamName}.`,
        theirs ? `Trading with ${theirs.teamName}.` : "",
        hadAssets ? "Both sides have been cleared." : "",
      ]
        .filter(Boolean)
        .join(" "),
    );
    onTradeChange?.();
  }

  const proposal: TradeProposal | null =
    myTeam === null || theirTeam === null || (incoming.length === 0 && outgoing.length === 0)
      ? null
      : { myRosterId: myTeam.rosterId, theirRosterId, incoming, outgoing };

  return {
    myTeam,
    theirTeam,
    otherTeams,
    theirRosterId,
    incoming,
    outgoing,
    valueIn,
    valueOut,
    /** Null until something is on either side. */
    proposal,
    picker,
    openPicker: (side: Side, kind: PickerKind) => setPicker({ side, kind }),
    closePicker,
    announcement,
    teamOf,
    assetsOf,
    addAsset,
    removeAsset,
    changeTheirTeam,
    changeMyTeam,
  };
}

export type LeagueTrade = ReturnType<typeof useLeagueTrade>;
