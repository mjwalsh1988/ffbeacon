import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bustMemo } from "@/lib/memo-ttl";
import { buildInitialsIndex, classifyContent, initialsLine, playersWithInitials, type InitialsPlayer } from "./player-initials";

const player = (id: string, full_name: string, extra: Partial<InitialsPlayer> = {}): InitialsPlayer => ({
  id,
  full_name,
  position: "WR",
  team: "SEA",
  status: "active",
  ranked: true,
  ...extra,
});

const JSN = player("1", "Jaxon Smith-Njigba");
const line = (text: string, players: InitialsPlayer[]) => initialsLine({ text }, buildInitialsIndex(players));

describe("initialsLine", () => {
  it("names the one player, with no team or position", () => {
    expect(line("More history for JSN", [JSN])).toBe("Initials in this post: JSN is Jaxon Smith-Njigba.");
  });

  it("ends with one period after a name that has its own", () => {
    expect(line("OBJ is back", [player("3", "Odell Beckham Jr.")])).toBe("Initials in this post: OBJ is Odell Beckham Jr.");
  });

  it("names each set of initials once", () => {
    const out = line("JSN and CMC, then JSN", [JSN, player("2", "Christian McCaffrey")]);
    expect(out).toBe("Initials in this post: JSN is Jaxon Smith-Njigba; CMC is Christian McCaffrey.");
  });

  it("adds nothing when nobody or more than one player fits", () => {
    expect(line("JSN again", [])).toBeNull();
    expect(line("JSN again", [JSN, player("2", "Jordan Sims-Nelson")])).toBeNull();
  });

  it("counts a defender as a second answer but never names one", () => {
    const defender = player("2", "Jordan Sims-Nelson", { position: "DB", ranked: false });
    expect(line("JSN again", [JSN, defender])).toBeNull();
    expect(line("JSN again", [defender])).toBeNull();
  });

  it("adds nothing for shorthand, two letters or a team defense", () => {
    expect(line("MVP of TNF", [player("1", "Mike Van Pelt"), player("2", "Tom Nash-Ford")])).toBeNull();
    expect(line("ZE is back", [player("1", "Zach Ertz")])).toBeNull();
    expect(line("GBP again", [player("1", "Green Bay Packers", { position: "DEF" })])).toBeNull();
  });
});

describe("the lookup", () => {
  const state = { reads: [] as string[], fail: false };
  /** 1,200 ranked players over two pages; the last one is the player looked for. */
  const ranked = Array.from({ length: 1200 }, (_, i) => `p${String(i).padStart(4, "0")}`);
  function fakeAdmin() {
    const from = (table: string) => {
      let ids: string[] = [];
      let range = [0, 999];
      const q: Record<string, unknown> = {
        in: (column: string, values: string[]) => ((ids = column === "id" ? values : ids), q),
        range: (a: number, b: number) => ((range = [a, b]), q),
        then: (resolve: (v: unknown) => unknown) => {
          state.reads.push(table);
          if (state.fail) return resolve({ data: null, error: new Error("down") });
          if (table === "rankings") {
            // The API never answers with more than 1,000 rows.
            const page = ranked.slice(range[0], Math.min(range[1] + 1, range[0] + 1000));
            return resolve({ data: page.map((player_id) => ({ player_id })), error: null });
          }
          return resolve({
            data: ids.map((id) => ({
              id,
              full_name: id === "p1199" ? "Jaxon Smith-Njigba" : `Aaa Bbb${id}`,
              position: "WR",
              team: "SEA",
              status: "active",
            })),
            error: null,
          });
        },
      };
      for (const m of ["select", "gte", "not", "order"]) q[m] = () => q;
      return q;
    };
    return { from } as never;
  }
  const compact = (text: string) => ({ text, quoted: null, retweeted: null });

  beforeEach(() => {
    bustMemo("ref:");
    state.reads = [];
    state.fail = false;
  });
  afterEach(() => {
    bustMemo("ref:");
    vi.restoreAllMocks();
  });

  it("appends the line after the post, and finds a player past row 1,000", async () => {
    const post = compact("More history for JSN");
    expect(await classifyContent(fakeAdmin(), post)).toBe(
      `${JSON.stringify(post)}\n\nInitials in this post: JSN is Jaxon Smith-Njigba.`,
    );
  });

  it("reads the database once for many posts", async () => {
    await classifyContent(fakeAdmin(), compact("JSN again"));
    const first = state.reads.length;
    await classifyContent(fakeAdmin(), compact("CMC again"));
    expect(state.reads).toHaveLength(first);
  });

  it("reads nothing for a post with no initials in it", async () => {
    const post = compact("Josh Allen threw a TD on TNF");
    expect(await classifyContent(fakeAdmin(), post)).toBe(JSON.stringify(post));
    expect(state.reads).toEqual([]);
  });

  it("sends the post alone when the lookup fails", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    state.fail = true;
    const post = compact("JSN again");
    expect(await classifyContent(fakeAdmin(), post)).toBe(JSON.stringify(post));
    expect(await playersWithInitials(fakeAdmin(), "JSN")).toBeNull();
    // The failure is not kept: the next read answers.
    state.fail = false;
    expect(await playersWithInitials(fakeAdmin(), "JSN")).toHaveLength(1);
  });

  it("suggests players only for a name that is bare initials", async () => {
    expect((await playersWithInitials(fakeAdmin(), "J.S.N."))?.map((p) => p.id)).toEqual(["p1199"]);
    expect(await playersWithInitials(fakeAdmin(), "Jaxon")).toEqual([]);
  });
});
