"use client";

import { useMemo, useState } from "react";
import { FILTER_THRESHOLD, PanelFilterField } from "@/components/panel-filter-field";
import { SidePanel } from "@/components/side-panel";
import { PickTag } from "@/components/trade-ideas/pick-tag";
import type { BuilderTeam } from "@/components/trade-ideas/trade-builder";
import { MAX_BUILD_ASSETS_PER_SIDE } from "@/lib/trade-impact/proposal-url";
import type { BuildAsset } from "@/lib/trade-impact/types";
import { BuilderLiveRegion } from "./builder-live-region";
import { LeaguePickerRow } from "./league-picker-row";
import { fmtValue, pickKey, type LeagueSide, type PickerKind } from "./league-trade-assets";
import { projPointsLabel } from "@/lib/trade-finder/points-label";

/**
 * Picking assets out of the roster that owns one side, as a drawer.
 *
 * It stays open: every row carries its own button, so a package is one open and
 * one press per piece. An added row stays where it was and its button turns into
 * Remove, so nothing moves under the reader and a mistake is undone in place.
 */
export function LeagueAssetPicker({
  side,
  kind,
  team,
  added,
  atCap,
  onClose,
  onAdd,
  onRemove,
}: {
  side: LeagueSide;
  kind: PickerKind;
  team: BuilderTeam | null;
  /** Row key of everything on this side, mapped to the key that removes it. */
  added: Map<string, string>;
  atCap: boolean;
  /** Must keep one identity between renders, or the drawer moves focus. */
  onClose: () => void;
  onAdd: (asset: BuildAsset, label: string) => void;
  onRemove: (key: string, label: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [announcement, setAnnouncement] = useState("");
  const sideWords = side === "in" ? "receive" : "send";

  const players = useMemo(() => {
    if (!team || kind !== "player") return [];
    const q = query.trim().toLowerCase();
    return (
      team.players
        .filter(
          (p) =>
            q === "" ||
            p.name.toLowerCase().includes(q) ||
            p.position.toLowerCase().includes(q) ||
            (p.team ?? "").toLowerCase().includes(q),
        )
        // Most valuable first, and never re-sorted by what is in the deal.
        .sort((a, b) => b.value - a.value || a.name.localeCompare(b.name))
    );
  }, [kind, team, query]);

  const picks = useMemo(() => {
    if (!team || kind !== "pick") return [];
    const q = query.trim().toLowerCase();
    return team.picks
      .filter(
        (p) =>
          q === "" ||
          p.label.toLowerCase().includes(q) ||
          String(p.season).includes(q) ||
          (p.originalOwnerHandle ?? "").toLowerCase().includes(q) ||
          (p.originalTeamName ?? "").toLowerCase().includes(q),
      )
      .sort((a, b) => a.season - b.season || a.round - b.round || b.value - a.value);
  }, [kind, team, query]);

  const shown = kind === "player" ? players.length : picks.length;
  const roster = kind === "player" ? (team?.players.length ?? 0) : (team?.picks.length ?? 0);
  const noun = kind === "player" ? "player" : "pick";
  const nouns = shown === 1 ? noun : `${noun}s`;
  const filterStatus = query.trim()
    ? `${shown} ${nouns} match ${query.trim()}.`
    : `${shown} ${nouns} to choose from.`;

  function toggle(rowKey: string, label: string, asset: BuildAsset) {
    const storedKey = added.get(rowKey);
    if (storedKey !== undefined) {
      onRemove(storedKey, label);
      setAnnouncement(`${label} removed from what you ${sideWords}.`);
      return;
    }
    // Kept for parity with TradeBuilder: this says "added" even when the
    // builder refuses an asset that is already on the other side.
    onAdd(asset, label);
    setAnnouncement(`${label} added to what you ${sideWords}.`);
  }

  return (
    <SidePanel
      open
      onClose={onClose}
      title={kind === "player" ? "Add a player" : "Add a draft pick"}
      subtitle={
        team ? `${team.teamName}, to what you ${sideWords}` : `To what you ${sideWords}`
      }
    >
      {/* The drawer needs its own region: while focus is inside the dialog, the
          builder's region is outside what a screen reader listens to. */}
      <BuilderLiveRegion message={announcement} />

      {atCap && (
        <p className="mb-4 border-b border-line-soft py-3 text-sm text-ink-muted">
          That side already holds {MAX_BUILD_ASSETS_PER_SIDE} assets, which is the most
          one side can carry. Remove one below to add another.
        </p>
      )}

      {roster > FILTER_THRESHOLD && (
        <PanelFilterField
          label={kind === "player" ? "Filter players" : "Filter picks"}
          placeholder={kind === "player" ? "Name, position, or team" : "Year or owner"}
          value={query}
          onChange={setQuery}
          status={filterStatus}
        />
      )}

      {shown === 0 ? (
        <p className="border-b border-line-soft py-6 text-center text-sm text-ink-muted">
          {query.trim()
            ? "Nothing on this roster matches that."
            : kind === "player"
              ? "We hold no values for that roster, so there is nobody to offer."
              : "That team has no tradeable picks."}
        </p>
      ) : (
        <ul role="list" className="space-y-2">
          {kind === "player"
            ? players.map((player) => {
                const rowKey = `p:${player.playerId}`;
                return (
                  <li key={player.playerId}>
                    <LeaguePickerRow
                      added={added.has(rowKey)}
                      atCap={atCap}
                      name={player.name}
                      sideWords={sideWords}
                      onToggle={() =>
                        toggle(rowKey, player.name, {
                          kind: "player",
                          playerId: player.playerId,
                        })
                      }
                    >
                      <span className="block text-sm font-bold text-ink">{player.name}</span>
                      <span className="block text-xs text-ink-muted">
                        {[player.position, player.team].filter(Boolean).join(", ")}
                        {". "}
                        {player.noValue ? "No market value" : fmtValue(player.value)}
                        {player.projPoints !== null
                          ? `, ${projPointsLabel(player.projPoints)}`
                          : ""}
                      </span>
                    </LeaguePickerRow>
                  </li>
                );
              })
            : picks.map((pick) => {
                const rowKey = pickKey(pick);
                return (
                  <li key={rowKey}>
                    <LeaguePickerRow
                      added={added.has(rowKey)}
                      atCap={atCap}
                      name={pick.label}
                      sideWords={sideWords}
                      onToggle={() =>
                        toggle(rowKey, pick.label, {
                          kind: "pick",
                          season: pick.season,
                          round: pick.round,
                          pickPosition: pick.pickPosition,
                          originalRosterId: pick.originalRosterId,
                        })
                      }
                    >
                      <PickTag pick={pick} estimated={pick.positionEstimated} />
                      <span className="mt-0.5 block text-xs text-ink-muted">
                        {pick.noValue ? "No market value" : fmtValue(pick.value)}
                      </span>
                    </LeaguePickerRow>
                  </li>
                );
              })}
        </ul>
      )}

      {kind === "pick" && shown > 0 && (
        <p className="mt-4 border-t border-line-soft pt-3 text-xs leading-relaxed text-ink-subtle">
          Early, Mid and Late come from where the pick&apos;s original owner is projected
          to finish, not from who holds it: a team near the bottom of the standings sends
          an early pick and a contender sends a late one. Where a league has already
          published its draft order we use that instead.
        </p>
      )}
    </SidePanel>
  );
}
