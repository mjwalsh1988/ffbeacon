/**
 * Approve, reject, archive and edit an edition (plan section 10.1).
 *
 * Approval is the ONLY path to status = 'published' for a Brief, and it is
 * what earns the byline: the owner has read the draft and stands behind it.
 * It sets the article live, stamps relays.brief_id on every cited Relay,
 * resolves the review row, busts the homepage cache, submits the URL to
 * IndexNow and, when asked, enqueues the Discord post (the one place in this
 * feature that mentions anyone and carries a link).
 *
 * Rejecting keeps the edition row with status 'rejected' for the record; the
 * period reopens by itself because a period is due whenever it has no edition
 * in review or published. The next bundle carries the notes.
 *
 * Every write here is service-role and every caller sits behind requireAdmin
 * (app/admin/brief-desk/actions.ts).
 */

import { revalidateTag } from "next/cache";
import { after } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import type { JsonColumn } from "@/lib/json-column";
import { submitIndexNow } from "@/lib/indexnow";
import { bustMemo } from "@/lib/memo-ttl";
import { HAS_EDITIONS_MEMO_KEY } from "@/lib/sitemap/sections";
import { logBeaconBrief } from "@/lib/beacon-brief/ai";
import { clearBriefArticleCache } from "@/lib/beacon-brief/article-cache";
import { draftSchema } from "./draft-schema";
import { enqueueQueueJob } from "@/lib/beacon-brief/queue";
import { loadBeaconBriefSettings } from "@/lib/beacon-brief/settings";
import { citedRelayIds } from "./cited-relays";
import { writeEditionPair } from "./edition-pair";
import { openRetractedCorrections, type RetractedRelay } from "./corrections";
import { unacknowledgedMissing } from "./missing-data";
import { loadBriefDeskSettings } from "./settings";
import { textProblemsIn } from "./validate-draft";
import type { Draft } from "./types";

type Admin = SupabaseClient<Database>;

/** Markdown for articles.content_md, assembled from the draft's sections and FAQ. */
export function assembleContentMd(draft: Draft): string {
  const parts: string[] = [];
  if (draft.editor_take && draft.editor_take.trim()) {
    parts.push(`## Editor's take\n\n${draft.editor_take.trim()}`);
  }
  for (const s of draft.sections) parts.push(`## ${s.heading}\n\n${s.body_md.trim()}`);
  // The recaps, so the plain copy (the fallback render, RSS, the word count)
  // carries the game-by-game words too. The card figures stay in the datasets.
  if (draft.games.length > 0) {
    const games = draft.games.map((g) => {
      const [away, home] = g.game_key.split("-");
      const fun = g.fun_stat ? `\n\n${g.fun_stat.text.trim()}` : "";
      return `### ${away} at ${home}: ${g.headline}\n\n${g.recap_md.trim()}${fun}`;
    });
    parts.push(`## Game by game\n\n${games.join("\n\n")}`);
  }
  if (draft.faq.length > 0) {
    parts.push(
      `## Questions people ask\n\n${draft.faq.map((f) => `### ${f.question}\n\n${f.answer_md.trim()}`).join("\n\n")}`,
    );
  }
  return parts.join("\n\n") + "\n";
}

async function loadEdition(admin: Admin, editionId: string) {
  const { data } = await admin
    .from("brief_editions")
    .select("id, article_id, draft_payload, title_choice, season, week, period_end, relay_ids, validation_report")
    .eq("id", editionId)
    .maybeSingle();
  if (!data) return null;
  const { data: article } = await admin
    .from("articles")
    .select("id, slug, title, status")
    .eq("id", data.article_id)
    .maybeSingle();
  if (!article) return null;
  return { edition: data, article };
}

async function snapshotRevision(admin: Admin, articleId: string, title: string, contentMd: string, summary: string) {
  const { data: last } = await admin
    .from("article_revisions")
    .select("revision_number")
    .eq("article_id", articleId)
    .order("revision_number", { ascending: false })
    .limit(1)
    .maybeSingle();
  await admin.from("article_revisions").insert({
    article_id: articleId,
    revision_number: (last?.revision_number ?? 0) + 1,
    title,
    content_md: contentMd,
    tags: [],
    category_id: null,
    source_ingestion_id: null,
    change_summary: summary,
  });
}

export type PublishResult =
  | { ok: true; slug: string; warning?: string; discord?: "queued" | "off" }
  | { ok: false; error: string };

/** The retracted Relays among these ids, or null when they could not be read. */
async function loadRetracted(admin: Admin, ids: string[]): Promise<RetractedRelay[] | null> {
  if (ids.length === 0) return [];
  const { data, error } = await admin
    .from("relays")
    .select("id, ingestion_id, headline, status_reason")
    .in("id", ids)
    .eq("status", "retracted");
  return error || !data ? null : data;
}

/**
 * Whether another edition closing at the same instant is already published, or
 * null when that could not be read. A backfill redo is a 'draft' article, so it
 * is never counted.
 */
async function otherPublishedForPeriod(admin: Admin, periodEnd: string, articleId: string): Promise<boolean | null> {
  const { data: editions, error } = await admin
    .from("brief_editions")
    .select("article_id")
    .eq("period_end", periodEnd)
    .limit(50);
  if (error || !editions) return null;
  const ids = editions.map((e) => e.article_id).filter((id) => id !== articleId);
  if (ids.length === 0) return false;
  const { data: live, error: liveError } = await admin
    .from("articles")
    .select("id")
    .in("id", ids)
    .eq("status", "published")
    .limit(1);
  if (liveError || !live) return null;
  return live.length > 0;
}

export async function approveEdition(
  admin: Admin,
  input: {
    editionId: string;
    reviewedBy: string;
    postToDiscord: boolean;
    titleChoice: number | null;
    notes?: string | null;
    /** Retracted Relays the owner saw on the review page and approved anyway. */
    acknowledgedRetracted?: string[];
    /** The missing data the owner saw beside the button and approved anyway. */
    acknowledgedMissing?: string[];
  },
): Promise<PublishResult> {
  const loaded = await loadEdition(admin, input.editionId);
  if (!loaded) return { ok: false, error: "Edition not found." };
  const { edition, article } = loaded;
  if (article.status === "published") return { ok: false, error: "This edition is already published." };
  if (article.status !== "in_review") return { ok: false, error: `An edition with status ${article.status} cannot be approved.` };

  const parsed = draftSchema.safeParse(edition.draft_payload);
  if (!parsed.success) return { ok: false, error: "The stored draft no longer parses; reject it and redraft." };
  const draft = parsed.data;

  let title = article.title;
  let slug = article.slug;
  if (draft.title_options && draft.title_options.length > 0) {
    // An integer index into the options, checked as one: a non-integer such
    // as "constructor" indexes Array.prototype, passes a truthiness test, and
    // would publish under the original title before the title_choice write
    // failed.
    const choiceIndex = input.titleChoice;
    if (
      choiceIndex === null ||
      !Number.isInteger(choiceIndex) ||
      choiceIndex < 0 ||
      choiceIndex >= draft.title_options.length
    ) {
      return { ok: false, error: "Pick one of the three titles before approving an off-season edition." };
    }
    const choice = draft.title_options[choiceIndex];
    title = choice.title;
    slug = choice.slug;
    // Both tables, the same pair the validator checked. A Relay permalink lives
    // under /brief/relay/, but the slug columns share one namespace by
    // convention and the validator refuses a clash in either.
    const [{ data: takenArticle }, { data: takenRelay }] = await Promise.all([
      admin.from("articles").select("id").eq("slug", slug).neq("id", article.id).maybeSingle(),
      admin.from("relays").select("id").eq("slug", slug).maybeSingle(),
    ]);
    if (takenArticle) return { ok: false, error: `The slug ${slug} is already taken by another article.` };
    if (takenRelay) return { ok: false, error: `The slug ${slug} is already taken by a Relay.` };
  }

  const taken = await otherPublishedForPeriod(admin, edition.period_end, article.id);
  if (taken === null) {
    return { ok: false, error: "The other editions for this period could not be checked. Nothing was published. Try again." };
  }
  if (taken) {
    return { ok: false, error: "Another edition for this period is already published. Nothing was published. Reject this draft." };
  }

  const missingError = unacknowledgedMissing(edition.validation_report, input.acknowledgedMissing);
  if (missingError) return { ok: false, error: missingError };

  // Both reads come before the first write, so a failure publishes nothing.
  const relayIds = citedRelayIds(draft);
  const retracted = await loadRetracted(admin, relayIds);
  if (!retracted) return { ok: false, error: "The cited Relays could not be checked. Nothing was published. Try again." };
  const unseen = retracted.filter((r) => !input.acknowledgedRetracted?.includes(r.id));
  if (unseen.length > 0) {
    return {
      ok: false,
      error: `This edition cites retracted Relays: ${unseen.map((r) => `"${r.headline}"`).join(", ")}. Nothing was published. Reload the page, then tick the box to approve it anyway, or reject the draft.`,
    };
  }

  // The checkbox on the review page is a default, never the gate. The server
  // re-reads both Discord switches here (the worker drops the job when either
  // is off), so a stale page cannot queue a post the owner has switched off.
  let discordOn = false;
  if (input.postToDiscord) {
    try {
      discordOn =
        (await loadBriefDeskSettings(admin, { strict: true })).discordBriefsEnabled &&
        (await loadBeaconBriefSettings(admin, { strict: true })).discordEnabled;
    } catch {
      return { ok: false, error: "The Discord setting could not be read. Nothing was published. Try again." };
    }
  }

  const now = new Date().toISOString();
  // The guard is the `.eq("status", "in_review")`, and PostgREST returns no
  // error when it matches nothing, so the updated row is selected and zero rows
  // is read as a failure. Without that, a second click walked straight on to
  // stamp relays, revalidate, ping IndexNow and queue the Discord post again.
  const { data: published, error } = await admin
    .from("articles")
    .update({ title, slug, status: "published", published_at: now, last_updated: now })
    .eq("id", article.id)
    .eq("status", "in_review")
    .select("id")
    .maybeSingle();
  if (error) return { ok: false, error: error.message };
  if (!published) {
    return { ok: false, error: "This edition is no longer in review; it was approved or rejected by another action." };
  }
  // Here, not at the end: the edition is live even if a later step dies.
  clearBriefArticleCache();

  const fail = async (what: string, message: string) => {
    await logBeaconBrief(admin, {
      stage: "brief_desk",
      level: "error",
      message: `edition ${article.id} published but ${what} failed: ${message}`,
    });
  };

  const { error: editionErr } = await admin
    .from("brief_editions")
    .update({
      title_choice: input.titleChoice,
      // The stored draft takes the picked title too, so a later text edit does
      // not bring the old one back.
      ...(draft.title_options?.length
        ? { draft_payload: { ...(edition.draft_payload as object), title, slug } as unknown as JsonColumn }
        : {}),
      reviewed_by: input.reviewedBy,
      reviewed_at: now,
      review_notes: input.notes?.trim() || null,
    })
    .eq("id", edition.id);
  const warnings: string[] = [];
  if (editionErr) {
    await fail("the brief_editions review stamp", editionErr.message);
    warnings.push("The reviewer stamp, your notes and the picked title were not saved to the edition record.");
  }
  if (relayIds.length > 0) {
    const { error: relayErr } = await admin
      .from("relays")
      .update({ brief_id: article.id, updated_at: now })
      .in("id", relayIds);
    if (relayErr) await fail("stamping brief_id on the cited Relays", relayErr.message);
  }
  // Read again after the stamp, for a retraction that landed during the
  // approval. One the owner already ticked gets no correction row.
  const nowRetracted = await loadRetracted(admin, relayIds);
  if (!nowRetracted) {
    await fail("reading the cited Relays again", "read error");
    warnings.push("The cited Relays could not be checked again after publishing, so check them for retractions.");
  }
  const correctionError = await openRetractedCorrections(
    admin,
    article.id,
    (nowRetracted ?? []).filter((r) => !input.acknowledgedRetracted?.includes(r.id)),
  );
  if (correctionError) {
    await fail("opening a correction row", correctionError);
    warnings.push("A correction item for a retracted Relay could not be opened in Moderation.");
  }

  const { error: modErr } = await admin
    .from("beacon_brief_moderation")
    .update({ status: "approved", resolved_at: now, resolved_by: input.reviewedBy })
    .eq("article_id", article.id)
    .eq("type", "brief_review")
    .eq("status", "pending");
  if (modErr) await fail("resolving the review row", modErr.message);

  revalidateTag("home");
  // The hub, the editions listing and the sitemap index all ask "is any
  // edition published" through one memoised read; the first approval is the
  // moment that answer changes.
  bustMemo(HAS_EDITIONS_MEMO_KEY);
  // after(), not a floating promise: a promise left running when the action's
  // response is sent can be canceled, and the repo's other IndexNow callers
  // all use after() for exactly that reason.
  after(() => submitIndexNow([`/brief/${slug}`, "/brief", "/brief/editions"]));

  let queueDiscord = input.postToDiscord && discordOn;
  if (queueDiscord) {
    queueDiscord = await enqueueQueueJob(
      admin,
      "discord_post",
      { kind: "brief", article_id: article.id, ingestion_id: "" },
      now,
    );
    if (!queueDiscord) warnings.push("The Discord post could not be queued, so it will not be sent.");
  }

  await logBeaconBrief(admin, {
    stage: "brief_desk",
    level: "info",
    message: `edition approved and published: /brief/${slug}${
      queueDiscord
        ? " (Discord queued)"
        : input.postToDiscord
          ? discordOn
            ? " (Discord could not be queued)"
            : " (Discord asked for but a Discord switch is off)"
          : ""
    }`,
  });
  return {
    ok: true,
    slug,
    ...(queueDiscord ? { discord: "queued" as const } : {}),
    ...(input.postToDiscord && !discordOn ? { discord: "off" as const } : {}),
    ...(warnings.length > 0 ? { warning: warnings.join(" ") } : {}),
  };
}

export async function rejectEdition(
  admin: Admin,
  input: { editionId: string; reviewedBy: string; notes: string },
): Promise<PublishResult> {
  const notes = input.notes.trim();
  if (!notes) return { ok: false, error: "Rejection notes are required; the next draft reads them." };
  const loaded = await loadEdition(admin, input.editionId);
  if (!loaded) return { ok: false, error: "Edition not found." };
  if (loaded.article.status !== "in_review") return { ok: false, error: "Only an edition in review can be rejected." };
  const now = new Date().toISOString();
  // The status condition stops a reject that lands after an approve from taking
  // a live edition down. PostgREST reports no error when it matches nothing.
  const { data: rejected, error } = await admin
    .from("articles")
    .update({ status: "rejected", last_updated: now })
    .eq("id", loaded.article.id)
    .eq("status", "in_review")
    .select("id")
    .maybeSingle();
  if (error) return { ok: false, error: error.message };
  if (!rejected) {
    return { ok: false, error: "This edition is no longer in review; it was approved or rejected by another action. Nothing was rejected." };
  }
  clearBriefArticleCache();
  const { error: notesError } = await admin
    .from("brief_editions")
    .update({ review_notes: notes, reviewed_by: input.reviewedBy, reviewed_at: now })
    .eq("id", loaded.edition.id);
  const warnings: string[] = [];
  if (notesError) {
    // The next draft reads the notes, so a reject without them is put back.
    const { error: restoreError } = await admin
      .from("articles")
      .update({ status: "in_review", last_updated: now })
      .eq("id", loaded.article.id)
      .eq("status", "rejected");
    clearBriefArticleCache();
    if (!restoreError) {
      return { ok: false, error: `Your notes could not be saved, so nothing was rejected: ${notesError.message}` };
    }
    warnings.push("The edition was rejected, but your notes were not saved, so the next draft will not see them.");
  }
  const { error: modError } = await admin
    .from("beacon_brief_moderation")
    .update({ status: "rejected", resolved_at: now, resolved_by: input.reviewedBy })
    .eq("article_id", loaded.article.id)
    .eq("type", "brief_review")
    .eq("status", "pending");
  if (modError) warnings.push("The review item in Moderation could not be closed.");
  await logBeaconBrief(admin, { stage: "brief_desk", level: "info", message: `edition rejected: ${loaded.article.slug}` });
  return { ok: true, slug: loaded.article.slug, ...(warnings.length > 0 ? { warning: warnings.join(" ") } : {}) };
}

export async function archiveEdition(admin: Admin, input: { editionId: string; reviewedBy: string }): Promise<PublishResult> {
  const loaded = await loadEdition(admin, input.editionId);
  if (!loaded) return { ok: false, error: "Edition not found." };
  if (loaded.article.status !== "rejected") return { ok: false, error: "Only a rejected edition can be archived." };
  const { error } = await admin
    .from("articles")
    .update({ status: "archived", last_updated: new Date().toISOString() })
    .eq("id", loaded.article.id);
  if (error) return { ok: false, error: error.message };
  clearBriefArticleCache();
  return { ok: true, slug: loaded.article.slug };
}

export interface EditionTextEdit {
  title?: string;
  meta_description?: string;
  tl_dr?: string;
  /** Section id to new body markdown. */
  sections?: Record<string, string>;
  /** Block id to new caption and conclusion. Data is never editable. */
  blocks?: Record<string, { caption: string; conclusion: string }>;
  /** The owner's take. An empty string removes it. */
  editor_take?: string;
  /** game_key to new headline, recap and fun-stat sentence. The card's numbers are never editable. */
  games?: Record<string, { headline: string; recap_md: string; fun_stat_text?: string }>;
}

/**
 * Edit an edition's words. The draft payload is the source object, so the
 * edit lands there first (./edition-pair.ts) and content_md is re-assembled from it; a revision
 * snapshot records the change. Published editions are re-submitted to IndexNow.
 */
export async function updateEditionText(
  admin: Admin,
  input: { editionId: string; reviewedBy: string; edit: EditionTextEdit },
): Promise<PublishResult> {
  const loaded = await loadEdition(admin, input.editionId);
  if (!loaded) return { ok: false, error: "Edition not found." };
  const parsed = draftSchema.safeParse(loaded.edition.draft_payload);
  if (!parsed.success) return { ok: false, error: "The stored draft no longer parses." };
  const draft = parsed.data;
  const e = input.edit;
  // The article's title is written only when this edit changed it. An edition
  // approved before the picked title was stored still holds the old one in its
  // draft, so the live title is copied over it.
  const newTitle = typeof e.title === "string" && e.title.trim() ? e.title.trim() : null;
  const liveTitle = loaded.article.title;
  if (newTitle) {
    draft.title = newTitle;
  } else if (textProblemsIn(liveTitle, "title").length === 0 && draftSchema.safeParse({ ...draft, title: liveTitle }).success) {
    draft.title = liveTitle;
  }
  if (typeof e.meta_description === "string" && e.meta_description.trim()) draft.meta_description = e.meta_description.trim();
  if (typeof e.tl_dr === "string" && e.tl_dr.trim()) draft.tl_dr = e.tl_dr.trim();
  for (const s of draft.sections) {
    const body = e.sections?.[s.id];
    if (typeof body === "string" && body.trim()) s.body_md = body;
  }
  for (const b of draft.blocks) {
    const text = e.blocks?.[b.id];
    if (text) {
      b.caption = text.caption.slice(0, 300);
      b.conclusion = text.conclusion.slice(0, 300);
    }
  }
  if (typeof e.editor_take === "string") {
    draft.editor_take = e.editor_take.trim() ? e.editor_take.trim() : null;
  }
  for (const g of draft.games) {
    const text = e.games?.[g.game_key];
    if (!text) continue;
    if (text.headline.trim()) g.headline = text.headline.trim();
    if (text.recap_md.trim()) g.recap_md = text.recap_md.trim();
    if (g.fun_stat && typeof text.fun_stat_text === "string" && text.fun_stat_text.trim()) {
      g.fun_stat = { ...g.fun_stat, text: text.fun_stat_text.trim() };
    }
  }
  const check = draftSchema.safeParse(draft);
  if (!check.success) return { ok: false, error: check.error.issues.map((i) => i.message).join("; ") };

  // The same banned-character, banned-phrase and raw-HTML check the validator
  // ran on the draft. An edit rewrites exactly the strings that check covered,
  // and this one goes straight to a published page.
  const problems: string[] = [
    ...textProblemsIn(draft.title, "title"),
    ...textProblemsIn(draft.meta_description, "meta_description"),
    ...textProblemsIn(draft.tl_dr, "tl_dr"),
    ...draft.sections.flatMap((s) => textProblemsIn(s.body_md, `section "${s.id}" body`)),
    ...draft.blocks.flatMap((b) => [
      ...textProblemsIn(b.caption, `block "${b.id}" caption`),
      ...textProblemsIn(b.conclusion, `block "${b.id}" conclusion`),
    ]),
    ...(draft.editor_take ? textProblemsIn(draft.editor_take, "editor's take") : []),
    ...draft.games.flatMap((g) => [
      ...textProblemsIn(g.headline, `game ${g.game_key} headline`),
      ...textProblemsIn(g.recap_md, `game ${g.game_key} recap`),
      ...(g.fun_stat ? textProblemsIn(g.fun_stat.text, `game ${g.game_key} fun stat`) : []),
    ]),
  ];
  if (problems.length > 0) return { ok: false, error: problems.join("; ") };

  const now = new Date().toISOString();
  const contentMd = assembleContentMd(draft);
  const saved = await writeEditionPair(admin, {
    editionId: loaded.edition.id,
    edition: { draft_payload: draft as unknown as JsonColumn },
    previousEdition: { draft_payload: loaded.edition.draft_payload },
    articleId: loaded.article.id,
    article: {
      ...(newTitle ? { title: newTitle } : {}),
      meta_description: draft.meta_description,
      tl_dr: draft.tl_dr,
      content_md: contentMd,
      last_updated: now,
    },
  });
  if (!saved.ok) return saved;
  await snapshotRevision(admin, loaded.article.id, newTitle ?? liveTitle, contentMd, "Owner edit from the review page");
  if (loaded.article.status === "published") {
    after(() => submitIndexNow([`/brief/${loaded.article.slug}`]));
  }
  return { ok: true, slug: loaded.article.slug };
}
