"use client";

import { useCallback, useId, useState, type ComponentProps } from "react";
import { Scale } from "lucide-react";
import { Panel } from "@/components/dashboard-panel";
import type { TradeBuilder } from "@/components/trade-ideas/trade-builder";
import { MAX_BUILD_ASSETS_PER_SIDE, proposalHref } from "@/lib/trade-impact/proposal-url";
import type { BuildAsset, TradeProposal } from "@/lib/trade-impact/types";
import { BuilderLiveRegion } from "./builder-live-region";
import { LeagueAssetPicker } from "./league-asset-picker";
import { LeagueSide } from "./league-side";
import { LeagueTotals } from "./league-totals";
import {
  addedKeys,
  assetKey,
  sideTotal,
  totalsSentence,
  type LeagueSide as Side,
  type PickerKind,
} from "./league-trade-assets";
import { RunBar } from "./run-bar";

/**
 * The trade builder inside a league: two real rosters, priced by the values the
 * page hands down. It behaves exactly as TradeBuilder does, held to that by
 * describeLeagueBuilder in components/trade-ideas.
 *
 * Evaluate is a link, not a fetch. The deal is encoded in the address and the
 * page grades it on the server, so a trade can be shared, bookmarked and reached
 * with the back button, and one code path turns a proposal into a verdict.
 */
export function LeagueTradeBuilder({
  sleeperLeagueId,
  linkUsername,
  linkSource,
  myRosterId,
  teams,
  isDynasty,
  allowPicks,
  initialProposal,
}: ComponentProps<typeof TradeBuilder>) {
  const baseId = useId();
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

  function changeTeam(rosterId: number) {
    const team = otherTeams.find((t) => t.rosterId === rosterId) ?? null;
    setTheirRosterId(rosterId);
    // What you receive belonged to the previous team, so the server would reject
    // it on the new one.
    setIncoming([]);
    setAnnouncement(
      `Trading with ${team?.teamName ?? "another team"}. What you receive has been cleared. ${totalsSentence(0, valueOut)}`,
    );
  }

  if (myTeam === null || otherTeams.length === 0) {
    return (
      <Panel eyebrow="Not ready" title="Nothing to build with">
        <p className="text-sm leading-relaxed text-ink-muted">
          We could not read the rosters in this league, so there is nothing to put on
          either side of a deal. See the Overview tab.
        </p>
      </Panel>
    );
  }

  const proposal: TradeProposal | null =
    theirTeam === null || (incoming.length === 0 && outgoing.length === 0)
      ? null
      : { myRosterId, theirRosterId, incoming, outgoing };

  // The fragment is a real element outside the evaluation's Suspense boundary,
  // so it exists at first paint and the jump lands.
  const evaluateHref = proposal
    ? `${proposalHref(sleeperLeagueId, proposal, {
        searchedUsername: linkUsername,
        source: linkSource,
      })}#trade-evaluation`
    : null;

  const canAddPicks = isDynasty && allowPicks;
  const evaluateIcon = <Scale aria-hidden="true" className="h-4 w-4" />;

  return (
    <Panel
      eyebrow="Build"
      title="Build a trade"
      helper="Put anything on either side. Graded the same as a suggestion."
    >
      <BuilderLiveRegion message={announcement} />

      <div className="flex flex-col lg:flex-row">
        <LeagueSide
          side="out"
          headingId={`${baseId}-out-heading`}
          team={myTeam}
          assets={outgoing}
          total={valueOut}
          canAddPicks={canAddPicks && myTeam.picks.length > 0}
          controls={<p className="text-sm text-ink-muted">{myTeam.teamName}</p>}
          onAdd={(kind) => setPicker({ side: "out", kind })}
          onRemove={(key, label) => removeAsset("out", key, label)}
        />

        <LeagueSide
          side="in"
          headingId={`${baseId}-in-heading`}
          team={theirTeam}
          assets={incoming}
          total={valueIn}
          canAddPicks={canAddPicks && (theirTeam?.picks.length ?? 0) > 0}
          controls={
            <>
              <label htmlFor={`${baseId}-team`} className="ss-field-label">
                Trading with
              </label>
              {/* teamName already carries the owner's handle when there is one. */}
              <select
                id={`${baseId}-team`}
                value={theirRosterId}
                onChange={(e) => changeTeam(Number.parseInt(e.target.value, 10))}
                className="ss-field"
              >
                {otherTeams.map((team) => (
                  <option key={team.rosterId} value={team.rosterId}>
                    {team.teamName}
                  </option>
                ))}
              </select>
            </>
          }
          onAdd={(kind) => setPicker({ side: "in", kind })}
          onRemove={(key, label) => removeAsset("in", key, label)}
        />
      </div>

      <div className="space-y-6">
        <LeagueTotals valueIn={valueIn} valueOut={valueOut} />

        <RunBar
          hintId={`${baseId}-run-hint`}
          hint={
            evaluateHref
              ? "The review appears below, at its own address, so you can send it to whoever you are trading with."
              : "Add at least one player or pick to either side first."
          }
          action={
            evaluateHref
              ? { kind: "link", label: "Evaluate trade", icon: evaluateIcon, href: evaluateHref }
              : { kind: "button", label: "Evaluate trade", icon: evaluateIcon, disabled: true }
          }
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
          onClose={closePicker}
          onAdd={(asset, label) => addAsset(picker.side, asset, label)}
          onRemove={(key, label) => removeAsset(picker.side, key, label)}
        />
      )}
    </Panel>
  );
}
