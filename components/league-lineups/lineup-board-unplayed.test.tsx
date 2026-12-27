import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { LineupPlayer } from "@/lib/league-lineups/types";
import { LineupBoard } from "./lineup-board";

const player = (over: Partial<LineupPlayer>) =>
  ({
    playerId: "p",
    sleeperId: "1",
    name: "Sam Test",
    position: "TE",
    team: "DET",
    injuryStatus: null,
    nflOpponent: "SF",
    nflIsHome: true,
    opponentMultiplier: null,
    beatRate: null,
    availability: null,
    reliability: null,
    projected: 13.7,
    sigma: null,
    actual: null,
    rosterSlot: "bench",
    isInactive: false,
    positionalWar: null,
    environment: null,
    environmentTier: null,
    ...over,
  }) as LineupPlayer;

const render = (bench: LineupPlayer[], extra: Record<string, unknown> = {}) =>
  renderToStaticMarkup(
    createElement(LineupBoard, {
      groups: [],
      bench,
      reserve: [],
      taxi: [],
      week: 16,
      status: {
        phase: "live",
        label: "In progress",
        blurb: "",
        showsResults: true,
        showsAdvice: false,
      },
      isFinal: false,
      optimization: { setTotal: null, optimalTotal: null },
      opponent: null,
      environmentAverage: null,
      environmentUnavailable: false,
      positionalWarUnavailable: false,
      unprojectableSlotCount: 0,
      unprojectedSlotCount: 0,
      ...extra,
    } as unknown as ComponentProps<typeof LineupBoard>),
  );

describe("LineupBoard before a player's game", () => {
  it("says so in words, keeps the projection and shows no difference", () => {
    const html = render([player({ notPlayedYet: true })]);
    expect(html).toContain("Not played yet");
    expect(html).toContain("not played yet");
    expect(html).toContain("13.7");
    expect(html).not.toContain("0.0");
    expect(html).not.toContain("his projection</span>");
  });

  it("shows a real zero and its difference", () => {
    const html = render([player({ actual: 0 })]);
    expect(html).not.toContain("Not played yet");
    expect(html).toContain("0.0");
    expect(html).toContain("-13.7");
  });
});

describe("LineupBoard with no betting lines", () => {
  it("says they could not be loaded when the read failed, not that none are published", () => {
    const failed = render([player({})], { environmentUnavailable: true, environmentUnread: true });
    expect(failed).toContain("Betting lines could not be loaded");
    expect(failed).not.toContain("No betting lines are published");
    expect(render([player({})], { environmentUnavailable: true })).toContain(
      "No betting lines are published",
    );
  });
});
