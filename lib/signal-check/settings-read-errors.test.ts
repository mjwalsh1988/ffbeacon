import { beforeEach, describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, loadActiveRuleset, loadSignalCheckSettings } from "./settings";
import { bustMemo } from "@/lib/memo-ttl";

type Answer = { data: unknown; error: { message: string } | null };

/** A client that answers each table from `answers`, counting the reads. */
function client(answers: Record<string, Answer>) {
  const reads: string[] = [];
  const supabase = {
    from: (table: string) => {
      reads.push(table);
      const query: Record<string, unknown> = {
        then: (done: (a: Answer) => unknown) => Promise.resolve(answers[table]).then(done),
      };
      for (const method of ["select", "like", "eq", "order", "maybeSingle"]) {
        query[method] = () => query;
      }
      return query;
    },
  };
  return { supabase: supabase as never, reads };
}

const failed: Answer = { data: null, error: { message: "timeout" } };
const strict = { throwOnReadError: true };
const ruleset: Answer = { data: { id: "r1", version: 1 }, error: null };

beforeEach(() => bustMemo("settings:signal_check"));

describe("signal check reads that fail", () => {
  it("throws on a failed settings read when asked, and returns the defaults when not", async () => {
    const { supabase } = client({ beacon_settings: failed });

    await expect(loadSignalCheckSettings(supabase, strict)).rejects.toThrow("settings read failed");
    await expect(loadSignalCheckSettings(supabase)).resolves.toEqual(DEFAULT_SETTINGS);
  });

  it("reads again after a failed settings read", async () => {
    const answers = { beacon_settings: failed };
    const { supabase, reads } = client(answers);
    await loadSignalCheckSettings(supabase);
    answers.beacon_settings = {
      data: [{ key: "signal_check_neutral_label", value: "Fair Trade" }],
      error: null,
    };

    const settings = await loadSignalCheckSettings(supabase, strict);

    expect(settings.neutralLabel).toBe("Fair Trade");
    expect(reads).toHaveLength(2);
  });

  it("throws on a failed ruleset read when asked, and returns no rules when not", async () => {
    const { supabase } = client({ signal_check_rulesets: failed });

    await expect(loadActiveRuleset(supabase, strict)).rejects.toThrow("ruleset read failed");
    await expect(loadActiveRuleset(supabase)).resolves.toEqual({ version: null, rules: [] });
  });

  it("throws on a failed rules read when asked, and returns no rules when not", async () => {
    const { supabase } = client({ signal_check_rulesets: ruleset, signal_check_rules: failed });

    await expect(loadActiveRuleset(supabase, strict)).rejects.toThrow("rules read failed");
    await expect(loadActiveRuleset(supabase)).resolves.toEqual({ version: 1, rules: [] });
  });
});
