/**
 * The two writes that change an edition's words: brief_editions (the public
 * page renders from its draft_payload) and the articles row (title, plain copy,
 * feed). The edition row goes first; if the article write then fails, the
 * edition row is put back, so a page never pairs one version's payload with
 * another's text. Shared by the review page edit (./publish.ts) and the
 * backfill (./backfill.ts).
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { clearBriefArticleCache } from "@/lib/beacon-brief/article-cache";
import type { Database } from "@/lib/database.types";

type Tables = Database["public"]["Tables"];

export async function writeEditionPair(
  admin: SupabaseClient<Database>,
  input: {
    editionId: string;
    edition: Tables["brief_editions"]["Update"];
    /** The same columns as they are now, written back if the article write fails. */
    previousEdition: Tables["brief_editions"]["Update"];
    articleId: string;
    article: Tables["articles"]["Update"];
    /** Write the article only while it still has this status. */
    articleStatus?: string;
  },
): Promise<{ ok: true } | { ok: false; error: string }> {
  const { error: editionError } = await admin.from("brief_editions").update(input.edition).eq("id", input.editionId);
  if (editionError) return { ok: false, error: `Nothing was saved: ${editionError.message}` };
  // The live edition row has changed, so clear even if the article write fails.
  clearBriefArticleCache();

  let query = admin.from("articles").update(input.article).eq("id", input.articleId);
  if (input.articleStatus) query = query.eq("status", input.articleStatus);
  const { data: updated, error: articleError } = await query.select("id");
  if (!articleError && updated && updated.length === 1) return { ok: true };

  const reason = articleError?.message ?? "the article changed while saving";
  const { error: restoreError } = await admin
    .from("brief_editions")
    .update(input.previousEdition)
    .eq("id", input.editionId);
  clearBriefArticleCache();
  return {
    ok: false,
    error: restoreError
      ? `The save failed part way (${reason}) and the old draft could not be put back (${restoreError.message}). Check the page and save again.`
      : `Nothing was saved: ${reason}`,
  };
}
