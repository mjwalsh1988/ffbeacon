import { describe, expect, it } from "vitest";
import { CPU_MODES, RANDOM_CPU_PLAN } from "./cpu-modes";
import { dealCpuModes, resolveRoomCpu } from "./cpu-plans";
import { DEFAULT_CPU_WEIGHTS, withWeight } from "./cpu-weights";

const SLUGS = CPU_MODES.map((mode) => mode.slug);

/** The modes with no fewest or most. */
const UNLIMITED = CPU_MODES.map((mode) => ({ ...mode, dealLimits: undefined }));
const count = (plans: readonly string[], slug: string) => plans.filter((plan) => plan === slug).length;

describe("dealCpuModes limits", () => {
  const others = SLUGS.filter((slug) => slug !== "rebuild");
  const spread = (plans: readonly string[]) => {
    const counts = others.map((slug) => count(plans, slug));
    return Math.max(...counts) - Math.min(...counts);
  };

  it("is declared by the rebuilder alone", () => {
    expect(CPU_MODES.flatMap(({ slug, dealLimits }) => (dealLimits ? [[slug, dealLimits]] : []))).toEqual([
      ["rebuild", { min: 1, max: 3 }],
    ]);
  });

  it("gives 1 to 3 rebuilders to 2 to 15 random teams, and spreads the rest evenly, in 400 rooms", () => {
    for (let room = 0; room < 400; room += 1) {
      for (let teams = 2; teams <= 15; teams += 1) {
        const dealt = dealCpuModes(`room-${room}`, teams, CPU_MODES);
        expect(dealt).toHaveLength(teams);
        expect(count(dealt, "rebuild")).toBeGreaterThanOrEqual(1);
        expect(count(dealt, "rebuild")).toBeLessThanOrEqual(3);
        expect(spread(dealt)).toBeLessThanOrEqual(1);
      }
    }
  });

  it("leaves a single computer team fully random", () => {
    const seen = new Set(Array.from({ length: 200 }, (_, room) => dealCpuModes(`room-${room}`, 1, CPU_MODES)[0]));
    expect([...seen].sort()).toEqual([...SLUGS].sort());
  });

  it("counts the teams the owner set toward both limits, for every split of 2 to 15 teams", () => {
    for (let room = 0; room < 30; room += 1) {
      for (let teams = 2; teams <= 15; teams += 1) {
        for (let set = 1; set <= teams; set += 1) {
          for (const mode of SLUGS) {
            const byHand = Array<string>(set).fill(mode);
            const dealt = dealCpuModes(`room-${room}`, teams - set, CPU_MODES, byHand);
            expect(dealt).toHaveLength(teams - set);
            const rebuilders = count(dealt, "rebuild") + count(byHand, "rebuild");
            // The owner's own choices above the most stand, and random adds none.
            if (mode === "rebuild" && set >= 3) expect(count(dealt, "rebuild")).toBe(0);
            else if (teams > set) {
              expect(rebuilders).toBeGreaterThanOrEqual(1);
              expect(rebuilders).toBeLessThanOrEqual(3);
            }
            expect(spread(dealt)).toBeLessThanOrEqual(1);
          }
        }
      }
    }
  });

  it("fills the fewest in list order when there are too few random teams, and gives way when every mode is full", () => {
    const needy = CPU_MODES.map((mode) => ({ ...mode, dealLimits: { min: 2 } }));
    for (let room = 0; room < 50; room += 1) {
      expect(dealCpuModes(`room-${room}`, 3, needy).sort()).toEqual([SLUGS[0], SLUGS[0], SLUGS[1]].sort());
    }
    const full = CPU_MODES.map((mode) => ({ ...mode, dealLimits: { max: 1 } }));
    expect(dealCpuModes("room", 8, full)).toHaveLength(8);
  });

  it("is kept by resolveRoomCpu, which never changes a team set by hand and gives the same deal again", () => {
    for (let room = 0; room < 100; room += 1) {
      const teams = Array.from({ length: 12 }, (_, i) => ({ seat: i + 1, plan: i < 2 ? "rebuild" : "mix" }));
      const input = { roomId: `room-${room}`, override: null, teams };
      const { plans } = resolveRoomCpu(input);
      expect([plans.get(1), plans.get(2)]).toEqual(["rebuild", "rebuild"]);
      expect(count([...plans.values()], "rebuild")).toBeLessThanOrEqual(3);
      expect([...resolveRoomCpu(input).plans]).toEqual([...plans]);
    }
  });
});

describe("dealCpuModes", () => {
  it("is even to within one team however many teams are random, in 500 rooms", () => {
    const firsts = new Map(SLUGS.map((slug) => [slug, 0]));
    for (let room = 0; room < 500; room += 1) {
      const dealt = dealCpuModes(`room-${room}`, 16, UNLIMITED);
      firsts.set(dealt[0], firsts.get(dealt[0])! + 1);
      for (let teams = 1; teams <= 16; teams += 1) {
        const counts = SLUGS.map((slug) => count(dealCpuModes(`room-${room}`, teams, UNLIMITED), slug));
        expect(Math.max(...counts) - Math.min(...counts)).toBeLessThanOrEqual(1);
      }
    }
    // No mode always goes first.
    for (const count of firsts.values()) expect(count).toBeGreaterThan((500 / SLUGS.length) * 0.72);
  });

  it("gives a room the same deal every time, and leaves out a mode kept from it", () => {
    expect(dealCpuModes("room", 12, CPU_MODES)).toEqual(dealCpuModes("room", 12, CPU_MODES));
    const modes = CPU_MODES.map((mode, i) => ({ ...mode, inRandomDeal: i > 0 }));
    expect(dealCpuModes("room", 12, modes)).not.toContain(SLUGS[0]);
  });
});

describe("resolveRoomCpu", () => {
  const teams = [{ seat: 5, plan: RANDOM_CPU_PLAN }, { seat: 2, plan: "win_now" }, { seat: 9, plan: "retired_mode" }];

  it("settles the weights and every mode in one call, and a later admin change does not reach them", () => {
    const override = { maxTe: 3, modes: { win_now: { fallBonus: 0.1 } } };
    const frozen = resolveRoomCpu({ roomId: "room", override, teams });
    override.modes.win_now.fallBonus = 1;
    expect(frozen.weights).toEqual({ ...withWeight(DEFAULT_CPU_WEIGHTS, "modes.win_now.fallBonus", 0.1), maxTe: 3 });
    // A mode that is gone is dealt one like a random team.
    const [first, second] = dealCpuModes("room", 2, CPU_MODES);
    expect([...frozen.plans]).toEqual([[2, "win_now"], [5, first], [9, second]]);
    // It is stored as JSON and must come back the same.
    expect(JSON.parse(JSON.stringify(frozen.weights))).toEqual(frozen.weights);
  });

  it("uses the defaults when the stored override is bad", () => {
    expect(resolveRoomCpu({ roomId: "room", override: { maxTe: 99 }, teams }).weights).toEqual(DEFAULT_CPU_WEIGHTS);
  });
});
