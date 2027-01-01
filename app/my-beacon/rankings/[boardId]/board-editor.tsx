"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { ChevronDown, ChevronUp, GripVertical, Layers, SeparatorHorizontal, X } from "lucide-react";
import { PlayerHeadshot } from "@/components/player-headshot";
import { TierBreakLine } from "@/components/ranking-boards/tier-break-line";
import { RankGapChip } from "@/components/ranking-boards/rank-gap-chip";
import { saveBoardPlayers, saveBoardMeta, replaceBoardFromImport } from "../actions";
import {
  addTierBreak,
  BOARD_POSITIONS,
  computeBoardRanks,
  isSinglePositionScope,
  MAX_BOARD_NAME_LENGTH,
  moveTierBreak,
  normalizeTierBreaks,
  removeTierBreak,
  scopeLabel,
  scopePositions,
  shiftLabelsForAddedBreak,
  shiftLabelsForRemovedBreak,
  tierForRank,
  tierRanges,
  type BoardPlayer,
  type BoardScope,
  type ImportedRankingPlayer,
  type SearchablePlayer,
} from "@/lib/ranking-boards";
import { readerRanksFor, rankGap, type RankComparison } from "@/lib/ranking-boards/compare";
import { isDefender, positionNoun } from "@/lib/site";
import { AddPlayerCombobox } from "./add-player-combobox";
import { ImportFromRankings, type ImportFormat, type ImportSource } from "./import-from-rankings";
import { PositionFilterBar, type PositionFilter } from "./position-filter-bar";
import { AddTierBreakForm, TierBreakLineControls } from "./tier-break-controls";
import { CommunityPanel } from "./community-panel";
import { endSentence } from "@/lib/end-sentence";

const SAVE_DEBOUNCE_MS = 700;
/** A save whose request never came back. */
const UNREACHABLE = "Could not save your changes. They will be tried again with your next change.";
/** An import with no reply: the board on the server is unknown, so nothing may
 * be saved over it until the page has read it again. */
const UNCONFIRMED = "We could not confirm the import. Reload this page to see your board.";

type SaveState = "idle" | "saving" | "saved" | "error" | "held";

type DragItem = { kind: "player"; id: string } | { kind: "break"; rank: number };

export type { ImportFormat, ImportSource };

export function BoardEditor({
  boardId,
  initialName,
  scope,
  includesDefenders,
  initialTiersEnabled,
  initialTierBreaks,
  initialTierLabels,
  initialPlayers,
  importSources,
  importFormats,
  defaultSourceSlug,
  boardFormatSlug,
  comparisons,
  community,
  offerPanel,
}: {
  boardId: string;
  initialName: string;
  scope: BoardScope;
  includesDefenders: boolean;
  initialTiersEnabled: boolean;
  initialTierBreaks: number[];
  initialTierLabels: Record<string, string>;
  initialPlayers: BoardPlayer[];
  importSources: ImportSource[];
  importFormats: ImportFormat[];
  defaultSourceSlug: string | null;
  /** The format the board was built for, when it has one. */
  boardFormatSlug: string | null;
  /** "vs FF Beacon" and, once published, "vs community". Two columns, never
   * one column for both. */
  comparisons: RankComparison[];
  /** The quiet community side panel (plan 9.1). */
  community: {
    optOut: boolean;
    minPlayers: number;
    hasFormat: boolean;
    formats: { slug: string; displayName: string }[];
  };
  /** Staff only: the mock draft offer switch, drawn by the page. */
  offerPanel?: ReactNode;
}) {
  // Ties the position chips to the list they filter, for aria-controls.
  const listId = useId();

  const [name, setName] = useState(initialName);
  const [tiersEnabled, setTiersEnabled] = useState(initialTiersEnabled);
  const [tierBreaks, setTierBreaks] = useState<number[]>(
    () => normalizeTierBreaks(initialTierBreaks, initialPlayers.length).breaks,
  );
  const [tierLabels, setTierLabels] = useState<Record<string, string>>(initialTierLabels);
  const [players, setPlayers] = useState<BoardPlayer[]>(initialPlayers);
  const [positionFilter, setPositionFilter] = useState<PositionFilter>("all");
  const [saveState, setSaveState] = useState<SaveState>("idle");
  // Polite, human announcement of the most recent structural change, for
  // screen readers (the visual list updates instantly for sighted users).
  const [announcement, setAnnouncement] = useState("");

  const boardPositions = scopePositions(scope, includesDefenders);
  const holdsDefenders = boardPositions.some((p) => isDefender(p));

  // The action's own sentence, shown when a save is refused.
  const [saveError, setSaveError] = useState<string | null>(null);

  // ----- persistence plumbing -------------------------------------------
  const pendingRemovals = useRef<Set<string>>(new Set());
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Always read the freshest state inside the debounced flush.
  const playersRef = useRef(players);
  playersRef.current = players;
  const breaksRef = useRef(tierBreaks);
  breaksRef.current = tierBreaks;

  type MetaPatch = {
    name?: string;
    tiersEnabled?: boolean;
    tierLabels?: Record<string, string>;
  };
  const pendingMeta = useRef<MetaPatch>({});
  const metaTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Saves run one at a time, in the order they were asked for, so an older one
  // can never land or report after a newer one.
  const saveChain = useRef<Promise<void>>(Promise.resolve());
  const queuedSaves = useRef(0);
  // Which of the two saves last failed, so the next change retries it and the
  // other one succeeding does not read as "Saved".
  const playersFailed = useRef(false);
  const metaFailed = useRef(false);
  // While an import runs, a due save waits. After one with no reply, every save
  // waits for a reload.
  const importing = useRef(false);
  const saveWaited = useRef(false);
  const held = useRef(false);

  /** Queue a save. A job answers with its failure sentence, or null. "Saved"
   * shows only once nothing is waiting and nothing is still unsaved. */
  const enqueueSave = useCallback((job: () => Promise<string | null>) => {
    queuedSaves.current += 1;
    saveChain.current = saveChain.current.then(async () => {
      const error = held.current ? null : await job();
      queuedSaves.current -= 1;
      if (error !== null) {
        setSaveError(error);
        setSaveState("error");
      } else if (queuedSaves.current === 0) {
        const unsaved = playersFailed.current || metaFailed.current;
        setSaveState((state) => (state !== "saving" ? state : unsaved ? "error" : "saved"));
      }
    });
    return saveChain.current;
  }, []);

  const flushPlayers = useCallback(
    () =>
      enqueueSave(async () => {
        const snapshot = playersRef.current;
        const removals = Array.from(pendingRemovals.current);
        pendingRemovals.current = new Set();
        setSaveState("saving");
        let error: string | null;
        try {
          // The action re-derives ownership, validates every id and normalizes
          // the breaks against the saved length.
          const result = await saveBoardPlayers(
            boardId,
            removals,
            snapshot.map((p) => p.playerId),
            breaksRef.current,
          );
          error = result.ok ? null : result.error;
        } catch {
          error = UNREACHABLE;
        }
        playersFailed.current = error !== null;
        if (error !== null) {
          // Queue the removals again, except for a player added back since.
          const onBoard = new Set(playersRef.current.map((p) => p.playerId));
          for (const id of removals) {
            if (!onBoard.has(id)) pendingRemovals.current.add(id);
          }
        }
        return error;
      }),
    [boardId, enqueueSave],
  );

  const armPlayerSave = useCallback(() => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      saveTimer.current = null;
      if (importing.current) saveWaited.current = true;
      else void flushPlayers();
    }, SAVE_DEBOUNCE_MS);
  }, [flushPlayers]);

  // Flush any pending save when the component unmounts (navigation away).
  useEffect(() => {
    return () => {
      if (saveTimer.current) {
        clearTimeout(saveTimer.current);
        void flushPlayers();
      }
    };
  }, [flushPlayers]);

  // ----- board meta persistence -----------------------------------------
  const writeMeta = useCallback(
    () =>
      enqueueSave(async () => {
        const patch = pendingMeta.current;
        if (Object.keys(patch).length === 0) return null;
        pendingMeta.current = {};
        setSaveState("saving");
        let error: string | null;
        try {
          const result = await saveBoardMeta(boardId, patch);
          error = result.ok ? null : result.error;
        } catch {
          error = UNREACHABLE;
        }
        metaFailed.current = error !== null;
        // Queue a failed change again, underneath anything newer.
        if (error !== null) pendingMeta.current = { ...patch, ...pendingMeta.current };
        return error;
      }),
    [boardId, enqueueSave],
  );

  const armMetaSave = useCallback(() => {
    if (metaTimer.current) clearTimeout(metaTimer.current);
    metaTimer.current = setTimeout(() => {
      metaTimer.current = null;
      // An import arms this again when it ends.
      if (!importing.current) void writeMeta();
    }, SAVE_DEBOUNCE_MS);
  }, [writeMeta]);

  const schedulePlayerSave = useCallback(() => {
    armPlayerSave();
    if (metaFailed.current) armMetaSave();
  }, [armPlayerSave, armMetaSave]);

  const saveMeta = useCallback(
    (patch: MetaPatch) => {
      pendingMeta.current = { ...pendingMeta.current, ...patch };
      armMetaSave();
      if (playersFailed.current) armPlayerSave();
    },
    [armMetaSave, armPlayerSave],
  );

  /** Apply a new player list, keeping the lines at their ranks and dropping
   * (and announcing) any line the shorter board no longer reaches. */
  const commitPlayers = useCallback(
    (next: BoardPlayer[], message: string) => {
      const { breaks, removed } = normalizeTierBreaks(breaksRef.current, next.length);
      let labels = tierLabels;
      for (const rank of removed) {
        labels = shiftLabelsForRemovedBreak(labels, breaksRef.current, rank);
      }
      setPlayers(next);
      if (removed.length > 0) {
        setTierBreaks(breaks);
        setTierLabels(labels);
        saveMeta({ tierLabels: labels });
      }
      const lineNote =
        removed.length > 0 && tiersEnabled
          ? ` The tier line after rank ${removed.join(" and ")} was removed because the board is now shorter.`
          : "";
      setAnnouncement(`${message}${lineNote}`);
      schedulePlayerSave();
    },
    [tierLabels, tiersEnabled, saveMeta, schedulePlayerSave],
  );

  const importRankings = useCallback(
    async (
      imported: ImportedRankingPlayer[],
      provenance: { formatSlug: string; sourceSlug: string | null },
    ): Promise<{ ok: true } | { ok: false; error: string }> => {
      if (held.current) return { ok: false, error: UNCONFIRMED };
      importing.current = true;
      saveWaited.current = saveTimer.current !== null || playersFailed.current;
      if (saveTimer.current) {
        clearTimeout(saveTimer.current);
        saveTimer.current = null;
      }
      if (metaTimer.current) {
        clearTimeout(metaTimer.current);
        metaTimer.current = null;
      }
      // A failed import leaves the board as it was, so what was waiting to be
      // saved on it is still wanted.
      const resume = () => {
        importing.current = false;
        if (saveWaited.current) armPlayerSave();
      };

      // A save already on its way must land before the import does, and a
      // queued name or tier change is written first. This waits for both.
      await writeMeta();
      if (Object.keys(pendingMeta.current).length > 0 && metaFailed.current) {
        resume();
        return { ok: false, error: "The rankings were not imported. Try again." };
      }

      let result: Awaited<ReturnType<typeof replaceBoardFromImport>>;
      try {
        result = await replaceBoardFromImport(
          boardId,
          imported.map((p) => ({ playerId: p.playerId, tier: p.tier })),
          provenance,
        );
      } catch {
        result = { ok: false, unconfirmed: true, error: UNCONFIRMED };
      }
      if (!result.ok) {
        if (result.unconfirmed) {
          held.current = true;
          setAnnouncement("");
          setSaveState("held");
        } else {
          resume();
        }
        return { ok: false, error: result.error };
      }
      // The old list is gone: nothing queued for it applies any more.
      importing.current = false;
      pendingRemovals.current = new Set();
      playersFailed.current = false;
      delete pendingMeta.current.tierLabels;
      if (Object.keys(pendingMeta.current).length > 0) armMetaSave();
      else metaFailed.current = false;

      // The table never stores name/position/etc, so rebuild the display list
      // from the import payload, in the SERVER's persisted order.
      const byId = new Map(imported.map((p) => [p.playerId, p]));
      const next: BoardPlayer[] = result.order.flatMap((playerId) => {
        const src = byId.get(playerId);
        if (!src) return [];
        return [
          {
            rowId: null,
            playerId,
            slug: src.slug,
            name: src.name,
            position: src.position,
            team: src.team,
            sleeperId: src.sleeperId,
          },
        ];
      });
      setPlayers(next);
      setTierBreaks(result.tierBreaks);
      setTierLabels({});
      setSaveState(metaFailed.current ? "error" : "saved");
      const tierNote =
        result.importedTiers && tiersEnabled
          ? ` with ${result.tierBreaks.length + 1} tiers from the source`
          : "";
      setAnnouncement(
        `Imported ${next.length} player${next.length === 1 ? "" : "s"} from rankings${tierNote}.`,
      );
      return { ok: true };
    },
    [boardId, writeMeta, armPlayerSave, armMetaSave, tiersEnabled],
  );

  // ----- mutations -------------------------------------------------------
  const addPlayer = useCallback(
    (p: SearchablePlayer) => {
      if (players.some((x) => x.playerId === p.playerId)) return;
      pendingRemovals.current.delete(p.playerId);
      const next: BoardPlayer[] = [
        ...players,
        {
          rowId: null,
          playerId: p.playerId,
          slug: p.slug,
          name: p.name,
          position: p.position,
          team: p.team,
          sleeperId: p.sleeperId,
        },
      ];
      // A player added while a different position is on view lands on the
      // board but not in the visible list, so say so rather than report a
      // success the reader cannot find.
      commitPlayers(
        next,
        positionFilter !== "all" && p.position !== positionFilter
          ? `Added ${p.name} to the board at rank ${next.length}. They are not shown in the current ${positionNoun(positionFilter, "plural")} view.`
          : `Added ${p.name} to the board at rank ${next.length}.`,
      );
    },
    [players, positionFilter, commitPlayers],
  );

  const removePlayer = useCallback(
    (playerId: string) => {
      const target = players.find((x) => x.playerId === playerId);
      if (!target) return;
      pendingRemovals.current.add(playerId);
      commitPlayers(
        players.filter((x) => x.playerId !== playerId),
        `Removed ${target.name} from the board.`,
      );
    },
    [players, commitPlayers],
  );

  const movePlayer = useCallback(
    (playerId: string, direction: "up" | "down") => {
      const index = players.findIndex((x) => x.playerId === playerId);
      const swapWith = direction === "up" ? index - 1 : index + 1;
      if (index < 0 || swapWith < 0 || swapWith >= players.length) return;
      const next = [...players];
      [next[index], next[swapWith]] = [next[swapWith], next[index]];
      const passed = players[swapWith];
      const newRank = swapWith + 1;
      const tierNote =
        tiersEnabled && tierForRank(tierBreaks, newRank) !== tierForRank(tierBreaks, index + 1)
          ? `, now in tier ${tierForRank(tierBreaks, newRank)}`
          : "";
      // The row moves under the reader's focus: say where he landed and who
      // he passed, since nothing else would.
      commitPlayers(
        next,
        `${players[index].name} moved ${direction} to rank ${newRank}, ${
          direction === "up" ? "above" : "below"
        } ${passed.name}${tierNote}.`,
      );
    },
    [players, tiersEnabled, tierBreaks, commitPlayers],
  );

  /** Drag a player onto another's slot. A drag never changes a line: the
   * lines stay at their ranks and the players move past them. */
  const reorderByDrag = useCallback(
    (fromId: string, toId: string) => {
      if (fromId === toId) return;
      const fromIndex = players.findIndex((x) => x.playerId === fromId);
      const toIndex = players.findIndex((x) => x.playerId === toId);
      if (fromIndex < 0 || toIndex < 0) return;
      const next = [...players];
      const [moved] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, moved);
      commitPlayers(next, `${moved.name} moved to rank ${toIndex + 1}.`);
    },
    [players, commitPlayers],
  );

  // ----- tier lines ------------------------------------------------------
  const lineAnnouncement = (tier: number, startRank: number) =>
    endSentence(`Tier ${tier} now starts at rank ${startRank}, ${players[startRank - 1]?.name ?? ""}`);

  const addLine = (rank: number) => {
    const next = addTierBreak(tierBreaks, rank, players.length);
    if (next.length === tierBreaks.length) return;
    const labels = shiftLabelsForAddedBreak(tierLabels, tierBreaks, rank);
    setTierBreaks(next);
    setTierLabels(labels);
    saveMeta({ tierLabels: labels });
    const tier = tierForRank(next, rank + 1);
    setAnnouncement(
      `Tier line added after rank ${rank}. ${lineAnnouncement(tier, rank + 1)} There are now ${next.length + 1} tiers.`,
    );
    schedulePlayerSave();
  };

  const moveLine = (from: number, to: number) => {
    const next = moveTierBreak(tierBreaks, from, to, players.length);
    if (!next) return;
    setTierBreaks(next);
    setAnnouncement(lineAnnouncement(tierForRank(next, to + 1), to + 1));
    schedulePlayerSave();
  };

  const removeLine = (rank: number) => {
    const labels = shiftLabelsForRemovedBreak(tierLabels, tierBreaks, rank);
    const next = removeTierBreak(tierBreaks, rank);
    setTierBreaks(next);
    setTierLabels(labels);
    saveMeta({ tierLabels: labels });
    setAnnouncement(
      `Tier line after rank ${rank} removed. There ${next.length === 0 ? "is now 1 tier" : `are now ${next.length + 1} tiers`}.`,
    );
    schedulePlayerSave();
  };

  const toggleTiers = (enabled: boolean) => {
    setTiersEnabled(enabled);
    saveMeta({ tiersEnabled: enabled });
    setAnnouncement(
      enabled
        ? `Tiers shown. ${tierBreaks.length === 0 ? "Add a tier line to split the board." : `${tierBreaks.length + 1} tiers.`}`
        : "Tiers hidden. Your tier lines are kept.",
    );
  };

  const renameTier = (tier: number, label: string) => {
    const next = { ...tierLabels, [String(tier)]: label };
    if (label.trim().length === 0) delete next[String(tier)];
    setTierLabels(next);
    saveMeta({ tierLabels: next });
  };

  const commitName = (value: string) => {
    const cleaned = value.trim().slice(0, MAX_BOARD_NAME_LENGTH);
    if (cleaned.length === 0) {
      setName(initialName);
      return;
    }
    setName(cleaned);
    saveMeta({ name: cleaned });
  };

  const excludeIds = useMemo(() => new Set(players.map((p) => p.playerId)), [players]);
  const ranks = useMemo(() => computeBoardRanks(players), [players]);

  // Comparable ranks per comparison (positional on a one-position board, rank
  // among offensive players on an overall one; see lib/ranking-boards/compare).
  const comparisonRanks = useMemo(
    () => comparisons.map((c) => readerRanksFor(players, c)),
    [comparisons, players],
  );

  // Only multi-position boards get positional ranks and filters.
  const supportsPositionViews = !isSinglePositionScope(scope);

  const positionCounts = useMemo(() => {
    const counts = new Map<string, number>();
    players.forEach((p) => counts.set(p.position, (counts.get(p.position) ?? 0) + 1));
    return counts;
  }, [players]);

  const filterPositions = useMemo(
    () => BOARD_POSITIONS.filter((pos) => (positionCounts.get(pos) ?? 0) > 0),
    [positionCounts],
  );

  const activeFilter: PositionFilter = supportsPositionViews ? positionFilter : "all";
  const isFiltered = activeFilter !== "all";

  // An import can replace the board while a filter is active, leaving the
  // filter pointed at a position that is gone. Release it, or the board would
  // sit read-only with no control left to clear it.
  useEffect(() => {
    if (
      positionFilter !== "all" &&
      (filterPositions.length <= 1 || !filterPositions.includes(positionFilter))
    ) {
      setPositionFilter("all");
    }
  }, [positionFilter, filterPositions]);

  const visiblePlayers = useMemo(
    () => (isFiltered ? players.filter((p) => p.position === activeFilter) : players),
    [players, isFiltered, activeFilter],
  );

  const changeFilter = (next: PositionFilter) => {
    setPositionFilter(next);
    const total = players.length;
    const count = next === "all" ? total : positionCounts.get(next) ?? 0;
    setAnnouncement(
      next === "all"
        ? `Showing all ${total} player${total === 1 ? "" : "s"}. Reordering is back on.`
        : `Showing ${count} ${positionNoun(next, count === 1 ? "singular" : "plural")}. Reordering is off.`,
    );
  };

  // ----- drag ------------------------------------------------------------
  const [drag, setDrag] = useState<DragItem | null>(null);
  const [overId, setOverId] = useState<string | null>(null);
  const endDrag = () => {
    setDrag(null);
    setOverId(null);
  };
  const dropOn = (playerId: string) => {
    if (!drag) return;
    if (drag.kind === "player") {
      reorderByDrag(drag.id, playerId);
    } else {
      const rank = players.findIndex((p) => p.playerId === playerId) + 1;
      moveLine(drag.rank, rank);
    }
    endDrag();
  };

  const rowProps = (player: BoardPlayer, index: number) => {
    const rank = ranks.get(player.playerId);
    const overall = rank?.overall ?? index + 1;
    return {
      player,
      rank: overall,
      positionRank: supportsPositionViews ? rank?.positionRank ?? null : null,
      tier: tiersEnabled ? tierForRank(tierBreaks, overall) : null,
      isFirst: overall === 1,
      isLast: overall === players.length,
      readOnly: isFiltered,
      canAddLineBelow:
        tiersEnabled && !isFiltered && overall < players.length && !tierBreaks.includes(overall),
      comparisons: comparisons.map((c, i) => ({
        comparison: c,
        gap: rankGap(c, player, comparisonRanks[i].get(player.playerId)),
      })),
      isDragging: drag?.kind === "player" && drag.id === player.playerId,
      isDropTarget: overId === player.playerId,
      onMove: movePlayer,
      onRemove: removePlayer,
      onAddLineBelow: addLine,
      onDragStart: () => setDrag({ kind: "player", id: player.playerId }),
      onDragEnterRow: () => setOverId(player.playerId),
      onDragEndRow: endDrag,
      onDropRow: () => dropOn(player.playerId),
    } satisfies PlayerRowProps;
  };

  const ranges = tiersEnabled && !isFiltered ? tierRanges(tierBreaks, players.length) : null;

  return (
    <div className="space-y-8">
      <BoardHeader
        name={name}
        scope={scope}
        includesDefenders={includesDefenders}
        playerCount={players.length}
        saveState={saveState}
        saveError={saveError}
        onCommitName={commitName}
      />

      {/* Live region: structural changes are announced politely. */}
      <p aria-live="polite" className="sr-only">
        {saveState === "held" && announcement
          ? `${announcement} Not saved until you reload this page.`
          : announcement}
      </p>

      <CommunityPanel
        boardId={boardId}
        initialOptOut={community.optOut}
        playerCount={players.length}
        minPlayers={community.minPlayers}
        hasFormat={community.hasFormat}
        formats={community.formats}
      />

      {offerPanel}

      <TierControls
        tiersEnabled={tiersEnabled}
        tierCount={tierBreaks.length + 1}
        players={players}
        tierBreaks={tierBreaks}
        onToggle={toggleTiers}
        onAddLine={addLine}
      />

      <ImportFromRankings
        scope={scope}
        sources={importSources}
        formats={importFormats}
        defaultSourceSlug={defaultSourceSlug}
        defaultFormatSlug={boardFormatSlug}
        currentPlayerCount={players.length}
        onImport={importRankings}
      />

      <AddPlayerCombobox
        positions={boardPositions}
        holdsDefenders={holdsDefenders}
        excludeIds={excludeIds}
        onAdd={addPlayer}
      />

      {supportsPositionViews && filterPositions.length > 1 && (
        <PositionFilterBar
          positions={filterPositions}
          counts={positionCounts}
          active={activeFilter}
          totalCount={players.length}
          visibleCount={visiblePlayers.length}
          listId={listId}
          onChange={changeFilter}
        />
      )}

      <div id={listId}>
        {players.length === 0 ? (
          <p className="text-base text-ink-muted">
            No players on this board yet. Build it by comparing, import our rankings, or search
            above to add your first one.
          </p>
        ) : ranges ? (
          <div className="space-y-6">
            {ranges.map((range) => {
              const headingId = `${listId}-tier-${range.tier}`;
              const custom = tierLabels[String(range.tier)]?.trim() || null;
              const lineRank = range.start - 1;
              return (
                <section
                  key={range.tier}
                  aria-labelledby={headingId}
                  onDragOver={(event) => {
                    if (drag?.kind === "break") event.preventDefault();
                  }}
                >
                  <TierBreakLine tier={range.tier} label={custom} headingLevel={3} id={headingId}>
                    <TierLabelInput
                      tier={range.tier}
                      value={tierLabels[String(range.tier)] ?? ""}
                      onCommit={renameTier}
                    />
                    {range.tier > 1 && (
                      <TierBreakLineControls
                        tier={range.tier}
                        rank={lineRank}
                        players={players}
                        breaks={tierBreaks}
                        onMove={moveLine}
                        onRemove={removeLine}
                        onDragStart={(rank) => setDrag({ kind: "break", rank })}
                        onDragEnd={endDrag}
                      />
                    )}
                  </TierBreakLine>
                  <p className="sr-only">
                    Ranks {range.start} to {range.end}.
                  </p>
                  <ol start={range.start} className="flex flex-col">
                    {players.slice(range.start - 1, range.end).map((player, i) => (
                      <PlayerRow key={player.playerId} {...rowProps(player, range.start - 1 + i)} />
                    ))}
                  </ol>
                </section>
              );
            })}
          </div>
        ) : (
          <ol className="flex flex-col">
            {visiblePlayers.map((player, i) => (
              <PlayerRow key={player.playerId} {...rowProps(player, i)} />
            ))}
          </ol>
        )}
      </div>
    </div>
  );
}

/* ---------------- Header ---------------- */

function BoardHeader({
  name,
  scope,
  includesDefenders,
  playerCount,
  saveState,
  saveError,
  onCommitName,
}: {
  name: string;
  scope: BoardScope;
  includesDefenders: boolean;
  playerCount: number;
  saveState: SaveState;
  saveError: string | null;
  onCommitName: (value: string) => void;
}) {
  const [draft, setDraft] = useState(name);
  const inputId = useId();
  useEffect(() => setDraft(name), [name]);

  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0 flex-1">
        <label
          htmlFor={inputId}
          className="ss-kicker block"
        >
          Board name
        </label>
        <input
          id={inputId}
          value={draft}
          maxLength={MAX_BOARD_NAME_LENGTH}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={() => onCommitName(draft)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              event.currentTarget.blur();
            }
          }}
          className="ss-field mt-2 max-w-xl !text-xl font-bold"
        />
        <p className="mt-2 text-base text-ink-muted">
          {scopeLabel(scope, includesDefenders)} board, {playerCount} player
          {playerCount === 1 ? "" : "s"}.
        </p>
      </div>
      <SaveIndicator state={saveState} error={saveError} />
    </div>
  );
}

function SaveIndicator({ state, error }: { state: SaveState; error: string | null }) {
  // Not a live region: the import's own message has already said why.
  if (state === "held") {
    return (
      <p key="held" className="shrink-0 text-sm font-medium text-signal-danger">
        Not saving until you reload this page
      </p>
    );
  }
  const map = {
    idle: { text: "All changes saved", tone: "text-ink-subtle" },
    saving: { text: "Saving...", tone: "text-ink-muted" },
    saved: { text: "Saved", tone: "text-signal-success" },
    error: { text: "Save failed, retrying on next change", tone: "text-signal-danger" },
  } as const;
  const { text, tone } = map[state];
  return (
    <p aria-live="polite" className={`shrink-0 text-sm font-medium ${tone}`}>
      {state === "error" && error ? error : text}
    </p>
  );
}

/* ---------------- Tier controls ---------------- */

function TierControls({
  tiersEnabled,
  tierCount,
  players,
  tierBreaks,
  onToggle,
  onAddLine,
}: {
  tiersEnabled: boolean;
  tierCount: number;
  players: readonly BoardPlayer[];
  tierBreaks: readonly number[];
  onToggle: (enabled: boolean) => void;
  onAddLine: (rank: number) => void;
}) {
  const switchId = useId();
  const hintId = useId();
  return (
    <div className="ss-section space-y-6">
      <div className="flex flex-wrap items-center gap-4">
        <div className="flex items-center gap-3">
          <button
            id={switchId}
            type="button"
            role="switch"
            aria-checked={tiersEnabled}
            aria-describedby={hintId}
            onClick={() => onToggle(!tiersEnabled)}
            className={`relative inline-flex h-7 w-12 shrink-0 items-center before:absolute before:inset-x-0 before:-inset-y-2 before:content-[''] border border-line ${
              tiersEnabled ? "bg-violet" : "bg-ground"
            }`}
          >
            <span
              aria-hidden="true"
              className={`inline-block h-4 w-4 transform ${
                tiersEnabled ? "translate-x-6 bg-on-violet" : "translate-x-1 bg-ink"
              }`}
            />
          </button>
          <label htmlFor={switchId} className="flex items-center gap-2 text-base font-bold text-ink">
            <Layers aria-hidden="true" className="h-4 w-4" />
            Tiers
          </label>
        </div>
        {tiersEnabled && (
          <span className="ss-fig text-sm text-ink-muted">
            {tierCount} tier{tierCount === 1 ? "" : "s"}
          </span>
        )}
        <p id={hintId} className="text-sm text-ink-muted">
          {tiersEnabled
            ? "A tier line sits after a rank. It stays at that rank when players move past it."
            : "Turn on tiers to draw lines that split the board into bands."}
        </p>
      </div>
      {tiersEnabled && (
        <AddTierBreakForm players={players} breaks={tierBreaks} onAdd={onAddLine} />
      )}
    </div>
  );
}

function TierLabelInput({
  tier,
  value,
  onCommit,
}: {
  tier: number;
  value: string;
  onCommit: (tier: number, label: string) => void;
}) {
  const inputId = useId();
  return (
    <>
      <label htmlFor={inputId} className="sr-only">
        Tier {tier} label
      </label>
      <input
        id={inputId}
        key={`${tier}:${value}`}
        defaultValue={value}
        placeholder="Add a label"
        maxLength={40}
        onBlur={(event) => {
          if (event.target.value !== value) onCommit(tier, event.target.value);
        }}
        className="ss-field !min-h-11 !w-44 !px-2 !text-[15px]"
      />
    </>
  );
}

/* ---------------- Player row ---------------- */

type PlayerRowProps = {
  player: BoardPlayer;
  rank: number;
  /** Rank among same-position players, or null on a one-position board
   * (where it would just repeat the rank). */
  positionRank: number | null;
  /** The player's tier when tiers are shown. */
  tier: number | null;
  isFirst: boolean;
  isLast: boolean;
  readOnly: boolean;
  canAddLineBelow: boolean;
  comparisons: { comparison: RankComparison; gap: ReturnType<typeof rankGap> }[];
  isDragging: boolean;
  isDropTarget: boolean;
  onMove: (playerId: string, direction: "up" | "down") => void;
  onRemove: (playerId: string) => void;
  onAddLineBelow: (rank: number) => void;
  onDragStart: () => void;
  onDragEnterRow: () => void;
  onDragEndRow: () => void;
  onDropRow: () => void;
};

const rowButton =
  "ss-btn ss-btn-outline ss-btn-sm !min-w-11 !px-0";

function PlayerRow({
  player,
  rank,
  positionRank,
  tier,
  isFirst,
  isLast,
  readOnly,
  canAddLineBelow,
  comparisons,
  isDragging,
  isDropTarget,
  onMove,
  onRemove,
  onAddLineBelow,
  onDragStart,
  onDragEnterRow,
  onDragEndRow,
  onDropRow,
}: PlayerRowProps) {
  const dragProps = readOnly
    ? {}
    : {
        draggable: true,
        onDragStart: (event: React.DragEvent<HTMLLIElement>) => {
          event.dataTransfer.effectAllowed = "move";
          onDragStart();
        },
        onDragOver: (event: React.DragEvent<HTMLLIElement>) => {
          event.preventDefault();
          event.dataTransfer.dropEffect = "move";
        },
        onDragEnter: onDragEnterRow,
        onDragEnd: onDragEndRow,
        onDrop: (event: React.DragEvent<HTMLLIElement>) => {
          event.preventDefault();
          onDropRow();
        },
      };

  return (
    <li
      {...dragProps}
      className={`ss-row-edge flex flex-col gap-2 border-b border-line-soft py-3 sm:flex-row sm:items-center sm:gap-3 ${
        isDropTarget ? "bg-wash" : isDragging ? "border-dashed opacity-60" : ""
      }`}
    >
      <div className="flex min-w-0 flex-1 items-center gap-3">
        {!readOnly && (
          <span aria-hidden="true" title="Drag to reorder" className="hidden cursor-grab text-ink-subtle sm:block">
            <GripVertical className="h-4 w-4" />
          </span>
        )}

        {/* One real text node per figure; only the missing words are sr-only. */}
        <span className="flex shrink-0 items-center gap-1.5">
          <span className="ss-display min-w-9 text-center text-[30px]">
            <span className="sr-only">Rank </span>
            {rank}
            {tier != null && <span className="sr-only">, tier {tier}</span>}
          </span>
          {positionRank != null && (
            <span className="ss-tag">
              <span className="sr-only">, {positionNoun(player.position)} rank </span>
              <span aria-hidden="true">{player.position}</span>
              {positionRank}
            </span>
          )}
        </span>

        <PlayerHeadshot sleeperId={player.sleeperId} position={player.position} name={player.name} size={36} />

        <div className="min-w-0 flex-1">
          <p className="truncate text-base font-bold text-ink">{player.name}</p>
          <p className="truncate ss-fig text-sm text-ink-muted">
            {player.position}
            {player.team ? `, ${player.team}` : ""}
          </p>
        </div>

        {comparisons.length > 0 && (
          <div className="flex shrink-0 flex-col items-end gap-0.5 text-right">
            {comparisons.map(({ comparison, gap }) => (
              <span key={comparison.label} className="flex items-center gap-1.5">
                <span className="ss-label text-ink-subtle">
                  {comparison.label}
                </span>
                <RankGapChip gap={gap} subject={comparison.subject} />
              </span>
            ))}
          </div>
        )}
      </div>

      {!readOnly && (
        <div className="flex items-center justify-end gap-1.5 sm:shrink-0 sm:gap-1">
          <button
            type="button"
            onClick={() => onMove(player.playerId, "up")}
            disabled={isFirst}
            aria-label={`Move ${player.name} up`}
            className={rowButton}
          >
            <ChevronUp aria-hidden="true" className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => onMove(player.playerId, "down")}
            disabled={isLast}
            aria-label={`Move ${player.name} down`}
            className={rowButton}
          >
            <ChevronDown aria-hidden="true" className="h-4 w-4" />
          </button>
          {canAddLineBelow && (
            <button
              type="button"
              onClick={() => onAddLineBelow(rank)}
              aria-label={`Add a tier line below ${player.name}`}
              title="Add a tier line below"
              className={rowButton}
            >
              <SeparatorHorizontal aria-hidden="true" className="h-4 w-4" />
            </button>
          )}
          <button
            type="button"
            onClick={() => onRemove(player.playerId)}
            aria-label={`Remove ${player.name} from the board`}
            className={rowButton}
          >
            <X aria-hidden="true" className="h-4 w-4" />
          </button>
        </div>
      )}
    </li>
  );
}
