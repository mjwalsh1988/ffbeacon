/**
 * What adding a mode takes: its object, and a line in list.ts. This file stands in for
 * list.ts with two made up modes, one for dynasty and one for a draft kind that does not
 * exist yet, and checks that the engine, the settings and the screens take them as is.
 */

import "@/app/tools/trade-calculator/characterization-dom";
import { active, fire, mount, tick, unmount } from "@/app/tools/trade-calculator/characterization-harness";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MockDraftSettingsManager } from "@/app/admin/mock-draft/mock-draft-settings-manager";
import { ComputerExplainer } from "@/components/mock-draft/computer-explainer";
import { everything, tags, text } from "@/components/mock-draft/draft/draft-fixtures";
import { PlanExplainer, PlanSelect } from "@/components/mock-draft/lobby/plan-select";
import { PlanTag } from "@/components/mock-draft/plan-tag";
import { resolveRoomCpu } from "../cpu-plans";
import { CPU_WEIGHT_RULES, DEFAULT_CPU_WEIGHTS, readWeight, withWeight } from "../cpu-weights";
import { dynastyDefaultLineup, DYNASTY_CPU_WEIGHTS } from "../kinds/dynasty-startup";
import { fillCpuPlans } from "../run-again";
import { applyMockDraftPatch, defaultMockDraftSettings, parseMockDraftSettings } from "../settings-rules";
import { buildSyntheticPool, simulateDraft, syntheticFormat } from "../test-fixtures";
import { CPU_MODES, isCpuPlan, offeredCpuModes, RANDOM_CPU_PLAN } from ".";
import { MODE_PARTS } from "./tuning";
import type { CpuMode } from "./types";

const saveMock = vi.hoisted(() => vi.fn());
vi.mock("@/app/admin/mock-draft/actions", () => ({ saveMockDraftSettings: saveMock }));
vi.mock("@/components/mock-draft/room-announcer", () => ({ useRoomAnnouncer: () => ({ polite: () => {} }) }));
vi.mock("./list", async (original) => {
  const { CPU_MODES: real } = await original<typeof import("./list")>();
  const base = real[1];
  // Spread on purpose: it shares its groups of numbers with the mode it copies.
  const fourth: CpuMode = {
    ...base, slug: "upside-hunter", label: "Upside hunter", meaning: "Chases big weeks.", adminNote: "Made up.",
    takeover: false, profile: { ...base.profile, taste: 0 },
  };
  const other: CpuMode = {
    ...fourth, slug: "weekly-floor", label: "Weekly floor", meaning: "Plays it safe.",
    offeredIn: { kinds: ["redraft" as never], formats: "all" }, takeover: true,
  };
  return { CPU_MODES: [...real, fourth, other] };
});

const FOURTH = "upside-hunter";
const OTHER = "weekly-floor";
const DYNASTY = "dynasty-startup";

beforeEach(() => {
  vi.useFakeTimers();
  // React reads the form on submit, and the test page's form is not a real one.
  vi.stubGlobal("FormData", class {});
  saveMock.mockReset();
});
afterEach(async () => {
  await unmount();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("the engine", () => {
  it("deals it evenly, drafts by it and leaves the other kind's mode out", () => {
    expect(offeredCpuModes(DYNASTY).map((mode) => mode.slug)).toEqual(
      CPU_MODES.map((mode) => mode.slug).filter((slug) => slug !== OTHER),
    );
    expect(Object.keys(DYNASTY_CPU_WEIGHTS.modes)).not.toContain(OTHER);
    const teams = Array.from({ length: 12 }, (_, i) => ({ seat: i + 1, plan: RANDOM_CPU_PLAN }));
    const { plans, weights } = resolveRoomCpu({
      roomId: "new", kind: DYNASTY, base: DYNASTY_CPU_WEIGHTS, override: null, teams,
    });
    expect([...plans.values()].filter((slug) => slug === FOURTH).length).toBeGreaterThanOrEqual(
      Math.floor(12 / offeredCpuModes(DYNASTY).length),
    );
    expect([...plans.values()]).not.toContain(OTHER);
    const used = new Set<string>();
    const picks = simulateDraft({
      roomId: "new",
      pool: buildSyntheticPool({ rookieRounds: 4, injuries: true }),
      format: syntheticFormat(true),
      lineup: dynastyDefaultLineup({ isSuperflex: true }),
      weights,
      planForSeat: (seat) => plans.get(seat)!,
      onPick: (choice) => used.add(choice.explanation.plan),
    });
    expect(picks).toHaveLength(240);
    expect(used).toContain(FOURTH);
  });

  it("is a choice for a team, and Run it again carries it", () => {
    expect(isCpuPlan(FOURTH)).toBe(true);
    const plans = fillCpuPlans([FOURTH, OTHER], { draftKind: DYNASTY, formatSlug: "dynasty-ppr-std", teams: 10 });
    expect(plans.slice(0, 2)).toEqual([FOURTH, RANDOM_CPU_PLAN]);
  });
});

describe("the saved numbers", () => {
  it("never shares them with the mode it was copied from", () => {
    const changed = structuredClone(DEFAULT_CPU_WEIGHTS);
    changed.modes.balanced.roster.benchFloor = 4;
    expect(changed.modes[FOURTH].roster.benchFloor).not.toBe(4);
    const result = applyMockDraftPatch(defaultMockDraftSettings(), {
      cpuWeights: { modes: { balanced: { roster: { benchFloor: 4 } } } },
    });
    expect(result.ok && result.settings.weights.modes[FOURTH].roster.benchFloor).toBe(
      DEFAULT_CPU_WEIGHTS.modes[FOURTH].roster.benchFloor,
    );
  });

  it.each([FOURTH, OTHER])("saves a number for %s and reads it back", (slug) => {
    const path = `modes.${slug}.fallBonus`;
    const result = applyMockDraftPatch(defaultMockDraftSettings(), {
      cpuWeights: withWeight(DEFAULT_CPU_WEIGHTS, path, 0.4),
    });
    if (!result.ok) throw new Error(JSON.stringify(result.errors));
    expect(result.settings.cpuWeights).toEqual({ modes: { [slug]: { fallBonus: 0.4 } } });
    const read = parseMockDraftSettings(JSON.parse(JSON.stringify(result.settings)));
    expect(read.invalid).toBe(false);
    expect(readWeight(read.settings.weights, path)).toBe(0.4);
  });
});

describe("the screens", () => {
  it("show it in the lobby and on the landing page, without the other kind's mode", async () => {
    const modes = offeredCpuModes(DYNASTY);
    await mount(
      <>
        <PlanSelect seat={7} plan={FOURTH} modes={modes} onChange={vi.fn()} />
        <PlanExplainer modes={modes} />
        <PlanTag plan={FOURTH} />
        <ComputerExplainer kind={DYNASTY} />
      </>,
    );
    expect(tags("option").map((option) => option.textContent)).toContain("Upside hunter");
    expect(tags("dt").map((term) => term.textContent)).toContain("Upside hunter");
    expect(text()).toContain("Computer mode: Upside hunter");
    expect(text()).toContain("Upside hunter: Chases big weeks.");
    expect(text()).not.toContain("Weekly floor");
  });

  it("give every mode a heading and one closed group on the admin page", async () => {
    await mount(<MockDraftSettingsManager initialSettings={defaultMockDraftSettings()} lastUpdated={null} />);
    const headings = everything().filter((el) => /^H[1-6]$/.test(el.nodeName));
    const levels = headings.map((el) => Number(el.nodeName[1]));
    levels.forEach((level, i) => expect(level).toBeLessThanOrEqual((levels[i - 1] ?? 1) + 1));
    const names = headings.map((el) => el.textContent);
    for (const mode of CPU_MODES) expect(names).toContain(mode.label);
    expect(names.filter((name) => name === MODE_PARTS[0].title)).toHaveLength(CPU_MODES.length);
    expect(tags("summary").map((el) => el.textContent)).toEqual(CPU_MODES.map((mode) => `${mode.label} numbers`));
    expect(tags("details").some((el) => el.hasAttribute("open"))).toBe(false);
    // Every number of every mode has its box.
    const boxes = tags("input").map((el) => el.id);
    for (const { path } of CPU_WEIGHT_RULES) expect(boxes.some((id) => id.endsWith(path.replaceAll(".", "-")))).toBe(true);
  });

  it("open the group that holds a refused number, and focus its box", async () => {
    saveMock.mockResolvedValue({
      ok: false, error: "No.", errors: [{ path: `cpuWeights.modes.${FOURTH}.taste`, message: "Too high." }],
    });
    await mount(<MockDraftSettingsManager initialSettings={defaultMockDraftSettings()} lastUpdated={null} />);
    // The test page's boxes have no validity of their own.
    const year = tags("input").find((el) => el.id.endsWith("rookieClassYear"))!;
    Object.assign(year, { validity: { badInput: false } });
    await fire(tags("form")[0], "submit");
    await tick();
    const open = tags("details").filter((el) => el.hasAttribute("open"));
    expect(open).toHaveLength(1);
    expect(open[0].textContent).toContain("Too high.");
    expect(active()?.id).toMatch(/upside-hunter-taste$/);
  });
});
