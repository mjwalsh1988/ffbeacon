/**
 * Moving the modes into profiles changed no pick. The hashes were taken from the
 * engine as it was before the move, and the old numbers still give the same drafts.
 */

import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { dynastyDefaultLineup } from "../kinds/dynasty-startup";
import { buildSyntheticPool, simulateDraft, syntheticFormat } from "../test-fixtures";
import { FIRST_CPU_WEIGHTS } from "./first-numbers-fixture";

const DRAFTS = [
  { superflex: false, rounds: 20, rookieRounds: 0, picks: "2aaa845b5bd8f6894c791c9d" },
  { superflex: false, rounds: 20, rookieRounds: 4, picks: "a172f8566341bbaddbbeafaf" },
  { superflex: false, rounds: 25, rookieRounds: 4, picks: "b0bfe3deb56777c69936aaa4" },
  { superflex: true, rounds: 20, rookieRounds: 0, picks: "460eb276862379cbbcac776e" },
  { superflex: true, rounds: 20, rookieRounds: 4, picks: "9beed59c8a9b53b6c1e216e6" },
  { superflex: true, rounds: 25, rookieRounds: 4, picks: "5cc7b597c0553f4a83f14263" },
];

describe("the move to mode profiles", () => {
  it.each(DRAFTS)(
    "gives the same draft: superflex $superflex, $rounds rounds, $rookieRounds rookie rounds",
    ({ superflex, rounds, rookieRounds, picks: before }) => {
      const picks = simulateDraft({
        roomId: `pin-${superflex}-${rounds}-${rookieRounds}`,
        pool: buildSyntheticPool({ superflex, rookieRounds }),
        format: syntheticFormat(superflex, rounds === 25),
        lineup: dynastyDefaultLineup({ isSuperflex: superflex }),
        rounds,
        weights: FIRST_CPU_WEIGHTS,
        planForSeat: (seat) => ["win_now", "balanced", "rebuild"][seat % 3],
      });
      const hash = createHash("sha256").update(picks.map((pick) => pick.entryId).join()).digest("hex");
      expect(hash.slice(0, 24)).toBe(before);
    },
  );
});
