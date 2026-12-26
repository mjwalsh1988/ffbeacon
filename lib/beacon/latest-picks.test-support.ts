import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";

/**
 * Tests only: a client whose latest_draft_pick_values answers `answer`. The
 * filters after rpc() are accepted and do nothing.
 */
export function withPicksFunction(
  client: SupabaseClient<Database>,
  answer: { data: unknown[] | null; error: { code?: string; message: string } | null },
): SupabaseClient<Database> {
  const builder = {
    select: () => builder,
    order: () => builder,
    range: (from: number, to: number) =>
      Promise.resolve({ ...answer, data: answer.data?.slice(from, to + 1) ?? null }),
  };
  return { from: client.from.bind(client), rpc: () => builder } as unknown as SupabaseClient<Database>;
}

export const NO_PICKS_FUNCTION = {
  data: null,
  error: { code: "PGRST202", message: "Could not find the function" },
};
