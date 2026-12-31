/**
 * The Discord half of Would You Rather.
 *
 * A real Discord poll, posted by the Beacon Relay webhook on the schedule an
 * admin picked, and its results folded back into the same tally the website
 * shows. Two jobs, both driven by the hourly cron:
 *
 *   postScheduledPoll   Is this hour one the admin selected? If so, and if this
 *                       slot has not already been posted, pick a trade and post
 *                       it as a poll to the channel its league type is pointed
 *                       at.
 *   ingestClosedPolls   Any poll past its close time gets read back once and
 *                       its counts added to the trade.
 *
 * WHY A WEBHOOK AND NOT THE BOT. Discord lets a webhook execute carry a poll,
 * and `GET /webhooks/{id}/{token}/messages/{id}` hands the poll's results back
 * authenticated by the token already in the URL. So posting and reading both
 * work with the webhook the site already stores, and no bot permission,
 * channel id, or gateway connection is involved. The existing bot token is
 * used elsewhere for membership and guild stats and is deliberately left out
 * of this path.
 *
 * A VOTE CANNOT BE COUNTED TWICE, AND NEITHER CAN A SCHEDULED POLL BE POSTED
 * TWICE.
 *   A scheduled post is claimed by `slot_key`, an Eastern "date-hour" string
 *   with a unique index over the non-null values. Two cron ticks inside the same
 *   Eastern hour, a retry, or two regions firing at once all collide on that key
 *   and only one posts. A MANUAL post from the admin panel writes no slot_key,
 *   so it claims nothing and is not limited: that guard is aimed at a duplicate
 *   cron tick, and a person pressing a button is not one.
 *   The row is written BEFORE the message is sent, for the same reason the
 *   league refresh endpoint writes its rate-limit row first: a claim taken
 *   after the work is a claim that does not stop the work.
 *
 *   Ingestion is claimed by a conditional update on `results_ingested_at`. Only
 *   the worker whose update actually matched a row goes on to touch the tally,
 *   and the trade's Discord totals are then RECOMPUTED as the sum of its polls
 *   rather than incremented. A sum cannot drift; an increment run twice can.
 *
 * DISCORD'S COUNTS ARE AGGREGATES WITH NO IDENTITIES ATTACHED, which is why
 * they live in their own pair of columns rather than as rows in the votes
 * table. Nothing pretends to know who voted on Discord, and nothing tries.
 *
 * BUT THE NAMES ARE AVAILABLE, FROM A DIFFERENT DOOR, and that is how a repeat
 * vote is stopped. `GET /channels/{id}/polls/{message}/answers/{answer}` returns
 * the voters themselves rather than a count. It is channel-scoped and needs the
 * bot rather than the webhook, which is why the channel id and the answer ids
 * are captured from the create response and stored on the poll row: neither can
 * be recovered afterwards.
 *
 *   Each voter becomes a row in would_you_rather_discord_votes, and the unique
 *   index on (trade_id, discord_user_id) is the guarantee. Somebody who already
 *   answered a poll on this trade is not inserted again, so a second vote adds
 *   nothing to the tally, however many times the trade has been posted and
 *   however many times ingestion runs.
 *
 *   When the bot cannot read a poll (not in that server, cannot see the
 *   channel, rate limited, not configured) the aggregate counts are used
 *   instead. They are right for that one poll, because Discord dedupes within a
 *   poll itself, but they carry no names, so the trade is flagged
 *   `discord_identity_gap` and is never posted again. That flag is the line
 *   between the trades the guarantee covers and the ones it cannot.
 *
 * THE TRADE IS PICKED FIRST AND THE CHANNEL FOLLOWS FROM IT.
 *   Each league type can have its own webhook, so a dynasty trade goes to the
 *   dynasty room and a best ball trade to the best ball room. But the pick is
 *   made on the trade's own merits, and the channel is read off the league it
 *   came out of afterwards. The channels are NOT a quota: a scheduled hour is
 *   never spent hunting for a trade of a particular type, and a week where the
 *   pool holds nothing but dynasty trades is a week of dynasty-room posts,
 *   which is an honest reflection of what the pool held.
 *
 *   The only way a channel constrains the pick is by not existing. A league
 *   type with no webhook and no fallback is kept out of the candidate set, so
 *   it costs silence in its own room rather than a wasted scheduled hour.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { SITE } from "@/lib/site";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { fetchWebhookPoll, postWebhookMessage, type DiscordMessageInput } from "@/lib/discord";
import { fetchPollAnswerVoters, hasDiscordBotToken } from "@/lib/discord-poll-voters";
import { isDiscordWebhookUrl } from "@/lib/discord-webhook-url";
import { buildPollAnswer, buildPollQuestion, type PollAsset } from "./poll-text";
import { loadRound, type LoadedRound } from "./round";
import { easternSlot, isPostHour, pollClosesAt, shouldIngestNow } from "./schedule";
import {
  categoryForLeagueMetadata,
  hasAnyWebhook,
  postableCategories,
  webhookForCategory,
  WYR_CATEGORY_LABEL,
  type LeagueCategoryKey,
} from "./routing";
import type { WouldYouRatherSettings } from "./default-settings";
import type { WyrRound, WyrSide } from "./types";

type Client = SupabaseClient<Database>;

/**
 * The message body's own limit. The poll's two limits live in ./poll-text.ts
 * beside the ladder that fits a trade inside them.
 */
const MESSAGE_CONTENT_MAX = 2000;

/**
 * The answer ids Discord assigns in practice, in the order answers are sent.
 *
 * A FALLBACK, NOT THE SOURCE OF TRUTH. Every poll posted from now on records
 * the ids Discord actually returned (`answer_id_a` / `answer_id_b`), because
 * assuming 1 and 2 is an assumption about somebody else's API. These are used
 * only for rows written before that was captured.
 */
const DEFAULT_ANSWER_ID: Record<WyrSide, number> = { a: 1, b: 2 };

/** The three periods a truncated string ends with. Never the ellipsis character. */
const ELLIPSIS = "...";

function truncate(text: string, max: number): string {
  if (text.length <= max) return text;
  // Budget the marker itself, so the result is genuinely within `max` rather
  // than three characters over it, which Discord would reject.
  const slice = text.slice(0, Math.max(0, max - ELLIPSIS.length));
  // Cut back to the last space so a name is not split mid-word, and fall back
  // to a hard cut only when there is no space worth using.
  const space = slice.lastIndexOf(" ");
  const body = space > max * 0.6 ? slice.slice(0, space) : slice;
  return `${body.trimEnd()}${ELLIPSIS}`;
}

/** One side's assets, in the shape the answer builder wants. */
function pollAssets(round: WyrRound, side: WyrSide): PollAsset[] {
  return round.sides[side].map((a) =>
    a.kind === "pick"
      ? {
          kind: "pick" as const,
          season: a.pickSeason,
          round: a.round,
          slot: a.pickSlot,
          label: a.name,
        }
      : { kind: "player" as const, name: a.name },
  );
}

/**
 * The league format as one plain sentence: "Dynasty, 12 teams, Superflex, PPR,
 * TE premium (plus 0.75 per catch). Starts 1 QB, 2 RB, 3 WR, 1 TE, 1 FLEX, 1 SF."
 *
 * The season is left out: the poll is posted in that season, so saying it adds
 * a number and no information. Null when nothing about the format was recorded,
 * so the message carries no line rather than one saying it knows nothing.
 */
function formatSentence(bullets: string[]): string | null {
  let lineup: string | null = null;
  const facts: string[] = [];
  for (const b of bullets) {
    if (b === "Format not recorded" || /^\d{4} season$/.test(b)) continue;
    if (b.startsWith("Starting lineup: ")) {
      lineup = b.slice("Starting lineup: ".length);
      continue;
    }
    facts.push(b.replace(/^TE premium, (plus .+)$/, "TE premium ($1)"));
  }
  const parts = [
    facts.length > 0 ? `${facts.join(", ")}.` : null,
    lineup ? `Starts ${lineup}.` : null,
  ].filter((p): p is string => p !== null);
  return parts.length > 0 ? parts.join(" ") : null;
}

/**
 * The closing line. A few wordings, chosen by the trade id, so a channel that
 * gets three of these a day does not read the same sentence three times. The
 * id rather than a clock, so a retried post says exactly what the first try
 * said.
 */
const CLOSERS = [
  "Pick a side. Breakdown is here once you've voted:",
  "Vote, then see how Signal Check scored it:",
  "Cast your vote. The full breakdown lives here:",
  "Make the call, then check the numbers:",
  "Who's taking it? Breakdown after you vote:",
];

function closerFor(tradeId: string): string {
  let h = 0;
  for (let i = 0; i < tradeId.length; i += 1) h = (h * 31 + tradeId.charCodeAt(i)) >>> 0;
  return CLOSERS[h % CLOSERS.length];
}

/**
 * The message and its poll.
 *
 * Deliberately short. The poll buttons already name every asset on both sides,
 * so the body does not list them again: it says what kind of league the trade
 * came from, because a 1st in a 10-team redraft is not a 1st in a 12-team
 * superflex dynasty, and links to the breakdown. Everything is in `content`
 * rather than an embed so it reads the same in the client, in a notification,
 * and to a screen reader. No manager is named anywhere in it.
 */
export function buildPollMessage(
  round: WyrRound,
  opts: { siteUrl: string; mentionRoleIds: string[] },
): DiscordMessageInput | null {
  const kindLabel = round.kind === "startup" ? " (startup draft trade)" : "";

  // The buttons first, because either one failing means this trade cannot be
  // posted at all and there is no point building the body. 55 characters is a
  // hard rejection, and a button listing three of a side's five players would
  // describe a trade nobody proposed.
  const answerA = buildPollAnswer(pollAssets(round, "a"), "a");
  const answerB = buildPollAnswer(pollAssets(round, "b"), "b");
  if (!answerA || !answerB) return null;

  const mentions = opts.mentionRoleIds.map((id) => `<@&${id}>`).join(" ");
  const body = [
    // null for an absent line, NOT "": the one "" after the mentions is a
    // deliberate paragraph break, and a filter on "" would remove it too.
    mentions ? `${mentions}\n` : null,
    `**Would you rather?**${kindLabel}`,
    formatSentence(round.formatBullets),
    // Angle brackets suppress Discord's link preview. Without them the embed
    // card is taller than the message and pushes the poll off screen.
    `${closerFor(round.tradeId)} <${opts.siteUrl}/games/would-you-rather>`,
  ]
    .filter((line): line is string => line !== null)
    .join("\n");

  return {
    content: truncate(body, MESSAGE_CONTENT_MAX),
    allowedRoleIds: opts.mentionRoleIds,
    poll: {
      // The format, in short forms. A first-round pick in a 10-team redraft is
      // not the asset it is in a 12-team superflex dynasty, and the button is
      // where the reader is actually deciding.
      question: buildPollQuestion(round.formatShort),
      // Already inside 55 by construction; nothing here truncates, because a
      // truncated answer is a wrong answer rather than a shorter one.
      answers: [answerA.text, answerB.text],
      durationHours: 0, // replaced by the caller, which knows the setting
    },
  };
}

async function loadWebhookUrl(admin: Client, webhookId: string): Promise<string | null> {
  const { data, error } = await admin
    .from("discord_webhooks")
    .select("url, is_active")
    .eq("id", webhookId)
    .maybeSingle();
  // A failed read is not a webhook that is missing or off.
  if (error) throw new Error(`discord_webhooks read: ${error.message}`);
  if (!data || !data.is_active) return null;
  const url = data.url.trim();
  if (!isDiscordWebhookUrl(url)) {
    console.error(
      "[would-you-rather] a stored webhook url failed validation; refusing to fetch it",
    );
    return null;
  }
  return url;
}

/** What happened for one destination channel on one scheduled hour. */
/** What happened on one scheduled hour, and which channel it went to. */
export type PostOutcome =
  | { status: "skipped"; reason: string; route: RouteSummary | null }
  | {
      status: "posted";
      route: RouteSummary;
      tradeId: string;
      slotKey: string;
      messageId: string | null;
      /** The poll went out and something about recording it did not. */
      warning?: string;
    }
  | { status: "error"; reason: string; route: RouteSummary | null };

/** The channel one poll went to, and the league type that sent it there. */
export interface RouteSummary {
  webhookId: string;
  /** Null when the trade's league object has not been stored yet. */
  category: LeagueCategoryKey | null;
  /** "Dynasty", or "Unknown league type" when it could not be derived. */
  label: string;
}

/**
 * How many recent trades the pick considers before choosing among them.
 *
 * A window rather than a single "best" row, so the channel does not get the
 * same deal on consecutive days, and bounded so the query stays a small read.
 */
const PICK_WINDOW = 60;

/**
 * How many trades one tick will try before giving the hour up.
 *
 * A trade can be ruled out only after it is picked (it stopped building, or it
 * cannot fit a poll button). Both are rare, so a handful of attempts is plenty,
 * and a bound is what stops a pool of unpostable trades from turning one cron
 * tick into an unbounded loop.
 */
const POST_ATTEMPTS = 5;

/**
 * How long after a poll closes we keep trying to read it before giving up.
 *
 * A 404 is settled the moment it arrives, and this is the backstop for
 * everything that is not: a webhook switched off and never switched back, a
 * Discord endpoint that answers 500 forever, a token rotated out from under us.
 * Each of those leaves a row unresolved, and an unresolved row keeps its place
 * in this sweep's window (ordered by closes_at ascending, limit 25) for as long
 * as it exists. Twenty five of them would stop ingestion for every other poll.
 *
 * Fourteen days is far beyond any honest wait. A poll that Discord never seals
 * is taken as it stands after POLL_FINALIZE_GRACE_MS, six hours, so nothing
 * legitimate is anywhere near this.
 */
const INGEST_GIVE_UP_MS = 14 * 24 * 60 * 60 * 1000;

/**
 * Post this hour's poll.
 *
 * ONE TRADE PER SCHEDULED HOUR, AND THE CHANNEL FOLLOWS THE TRADE. The pick is
 * made on the trade's own merits and only then routed, so the channels are not
 * a quota that has to be filled and a scheduled hour is never spent hunting for
 * a trade of a particular type. See lib/would-you-rather/routing.ts.
 *
 * Never throws. The cron that calls it records the outcome and moves on to
 * ingestion; a Discord outage must not take the ingestion half down with it.
 */
export async function postScheduledPoll(
  admin: Client,
  settings: WouldYouRatherSettings,
  now: Date = new Date(),
  opts: { manual?: boolean } = {},
): Promise<PostOutcome> {
  const cfg = settings.discord;
  const skip = (reason: string): PostOutcome => ({ status: "skipped", reason, route: null });

  if (!settings.game_enabled) return skip("The game is switched off.");
  if (!cfg.enabled) return skip("Discord posting is switched off.");
  if (!hasAnyWebhook(settings)) return skip("No webhook is selected for any league type.");
  // The clock, and the once-per-hour claim below it, belong to the SCHEDULE. An
  // admin pressing a button is not a retried cron tick, and telling them the
  // hour is taken when they want to send a second trade was the guard aimed at
  // the wrong thing.
  if (!opts.manual && !isPostHour(now, cfg.post_hours)) {
    return skip("This hour is not one of the scheduled times.");
  }

  const slot = easternSlot(now);

  try {
    // THE TRADE FIRST. Restricted only by what is postable at all: with a
    // fallback webhook set that is everything, and without one it is the league
    // types that have a channel of their own. A trade nothing could carry is
    // left out of the pick rather than chosen and then dropped, which would
    // waste the hour.
    //
    // A few attempts, because two things can rule a trade out only after it has
    // been picked: it may no longer build (its league or transaction went away
    // on a resync), and it may not fit inside Discord's 55 characters an answer
    // even fully condensed. Both mean "take a different trade" rather than
    // "give up on the hour", so the pick is retried with the failures excluded.
    const tried = new Set<string>();
    let loaded: LoadedRound | null = null;
    let message: DiscordMessageInput | null = null;
    let lastReason = "No trade is available to post.";

    for (let attempt = 0; attempt < POST_ATTEMPTS; attempt += 1) {
      const tradeId = await pickTradeForPoll(admin, postableCategories(settings), tried);
      if (!tradeId) break;
      tried.add(tradeId);

      const candidate = await loadRound(admin, tradeId);
      if (!candidate) {
        lastReason = "The chosen trade could not be built.";
        continue;
      }
      const built = buildPollMessage(candidate.round, {
        siteUrl: SITE.url,
        mentionRoleIds: cfg.mention_role_ids,
      });
      if (!built) {
        // Too many assets to name inside a poll button. Nothing is dropped from
        // the trade to make it fit; a different trade is posted instead.
        lastReason = "The trade was too large to fit a Discord poll answer.";
        continue;
      }
      loaded = candidate;
      message = built;
      break;
    }

    if (!loaded || !message) return skip(lastReason);

    // THE CHANNEL SECOND, read off the league the trade came out of.
    const category = categoryForLeagueMetadata(loaded.league.metadata);
    const webhookId = webhookForCategory(settings, category);
    const label = category ? WYR_CATEGORY_LABEL[category] : "Unknown league type";
    if (!webhookId) {
      return skip(`No channel is set for ${label.toLowerCase()} trades.`);
    }
    const route: RouteSummary = { webhookId, category, label };

    const webhookUrl = await loadWebhookUrl(admin, webhookId);
    if (!webhookUrl) {
      return {
        status: "skipped",
        reason: `The ${label} webhook is missing or switched off.`,
        route,
      };
    }

    // CLAIM THE SLOT BEFORE SENDING ANYTHING. A second tick inside this Eastern
    // hour collides on slot_key and gives up here, rather than after it has
    // already posted a duplicate.
    //
    // A MANUAL POST CLAIMS NO SLOT AT ALL, and writes a null slot_key. The
    // unique index covers non-null keys only (migration 0232), so an admin can
    // send as many as they like while the schedule keeps its one post an hour.
    // A null slot_key is also how the row says what it is: a post nobody
    // scheduled.
    const closesAt = pollClosesAt(now, cfg.poll_hours);
    const { data: claimed, error: claimError } = await admin
      .from("would_you_rather_discord_polls")
      .insert({
        trade_id: loaded.pool.id,
        webhook_id: webhookId,
        route_key: webhookId,
        slot_key: opts.manual ? null : slot.key,
        posted_at: now.toISOString(),
        closes_at: closesAt.toISOString(),
      })
      .select("id")
      .maybeSingle();
    if (claimError) {
      // Both unique indexes on this table are guards doing their job rather
      // than failures, so a 23505 is a skip. Named apart where Postgres tells
      // us which one fired, because "this hour is taken" and "this trade has
      // already been to Discord" send an admin looking in different places.
      if (claimError.code === "23505") {
        const detail = `${claimError.message} ${claimError.details ?? ""}`;
        const reason = detail.includes("one_per_trade")
          ? "That trade has already been posted to Discord once."
          : "This hour has already been posted.";
        return { status: "skipped", reason, route };
      }
      return { status: "error", reason: claimError.message, route };
    }
    if (!claimed) {
      return { status: "error", reason: "Could not claim the schedule slot.", route };
    }

    const sent = await postWebhookMessage(webhookUrl, {
      ...message,
      poll: { ...message.poll!, durationHours: cfg.poll_hours },
    });

    const tradeId = loaded.pool.id;
    // A poll that is, or may be, in the channel without an id to read it back by
    // holds its trade out of both passes of the picker for good.
    const holdTrade = (unreadable: boolean) =>
      writeWithOneRetry("the trade", () =>
        admin
          .from("would_you_rather_trades")
          .update({
            discord_posted_at: now.toISOString(),
            ...(unreadable ? { discord_identity_gap: true } : {}),
          })
          .eq("id", tradeId),
      );

    if (!sent.ok) {
      // Status 0 is no answer at all: a timeout can follow a delivered poll.
      const reason =
        sent.status === 0
          ? `No answer from Discord, so the poll may have arrived (${sent.error}). The trade will not be posted again.`
          : sent.error;
      // The claim row stays, marked failed. Keeping it is what stops the next
      // tick inside the same hour from hammering a Discord that is already
      // rejecting us, and it leaves the failure visible in the admin panel.
      await admin
        .from("would_you_rather_discord_polls")
        .update({ status: "error", error: reason.slice(0, 500) })
        .eq("id", claimed.id);
      const holdError = sent.status === 0 ? await holdTrade(true) : null;
      return { status: "error", reason: holdError ? `${reason} ${holdError}` : reason, route };
    }

    // The poll row first: without its message id the votes can never be read,
    // so the trade must then never be posted again.
    const pollError = await writeWithOneRetry("the poll", () =>
      admin
        .from("would_you_rather_discord_polls")
        .update({
          discord_message_id: sent.id,
          // Captured here or never. The endpoint that says WHO voted is
          // channel-scoped, a webhook URL does not name its channel, and the
          // create response is the only place Discord hands it over. Same for
          // the answer ids: read back rather than assumed, so a vote stays
          // attributed to the right side.
          discord_channel_id: sent.channelId,
          answer_id_a: sent.pollAnswerIds?.[0] ?? null,
          answer_id_b: sent.pollAnswerIds?.[1] ?? null,
        })
        .eq("id", claimed.id),
    );
    const failedWrites = [pollError, await holdTrade(!sent.id || pollError !== null)].filter(
      (e): e is string => e !== null,
    );
    // So the row can be repaired by hand.
    if (pollError && sent.id) failedWrites.push(`The Discord message id is ${sent.id}.`);
    if (!sent.id) failedWrites.push("Discord returned no message id, so its votes cannot be read.");

    return {
      status: "posted",
      route,
      tradeId,
      slotKey: slot.key,
      messageId: sent.id,
      ...(failedWrites.length > 0 ? { warning: failedWrites.join(" ") } : {}),
    };
  } catch (err) {
    return {
      status: "error",
      reason: err instanceof Error ? err.message : "Discord post failed.",
      route: null,
    };
  }
}

/**
 * A write that records a poll Discord already has. Tried twice, then logged.
 * Returns what went wrong, or null.
 */
async function writeWithOneRetry(
  what: string,
  write: () => PromiseLike<{ error: { message: string } | null }>,
): Promise<string | null> {
  let message = "";
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const { error } = await write();
    if (!error) return null;
    message = error.message;
  }
  console.error(`[would-you-rather] could not record ${what} after a send: ${message}`);
  return `Could not record ${what} after the send: ${message}.`;
}

/**
 * Which trade this hour gets.
 *
 * Two passes.
 *
 *   1. The newest trades Discord has never seen. Among those, the ones the site
 *      has collected fewest votes on, because a poll is worth most on a trade
 *      the room has not settled yet, and a random pick from that half so the
 *      channel does not get the same deal two days running.
 *   2. Nothing new left, so a good trade comes back around: the ones Discord
 *      saw longest ago, ONLY where every poll for that trade was read by voter.
 *
 * WHY THE SECOND PASS IS SAFE NOW. A repeat poll used to mean a repeat voter
 * counted twice, because Discord's totals carry no names. The voters are now
 * read by name and deduplicated by the database on
 * (trade_id, discord_user_id), so somebody who already called this trade adds
 * nothing the second time. `discord_identity_gap` marks the trades that
 * guarantee does not cover: any trade with a poll we could only count. Those
 * are excluded here and never posted again.
 *
 * `categories` is the postable set, not a preference. It is null in the normal
 * case, and non-null only when there is no fallback webhook and some league
 * type therefore has nowhere to go. Passing it never biases WHICH trade is
 * picked among the routable ones; it only keeps unroutable ones out.
 */
async function pickTradeForPoll(
  admin: Client,
  categories: readonly LeagueCategoryKey[] | null,
  /** Trades this tick has already tried and ruled out. */
  exclude: ReadonlySet<string> = new Set(),
): Promise<string | null> {
  if (categories && categories.length === 0) return null;

  let freshQuery = admin
    .from("would_you_rather_trades")
    .select("id, votes_a, votes_b")
    .eq("status", "active")
    .is("discord_posted_at", null);
  if (categories) freshQuery = freshQuery.in("league_category", categories);
  const { data: fresh, error: freshError } = await freshQuery
    .order("added_at", { ascending: false })
    .limit(PICK_WINDOW);
  if (freshError) throw new Error(`would_you_rather_trades read: ${freshError.message}`);

  const rows = (fresh ?? []).filter((r) => !exclude.has(r.id));
  if (rows.length > 0) {
    // Sorted in memory rather than in the query, because the vote total is the
    // sum of two columns and PostgREST cannot order on an expression. The
    // window is bounded above, so this is a sort of at most PICK_WINDOW rows.
    const byVotes = [...rows].sort((a, b) => a.votes_a + a.votes_b - (b.votes_a + b.votes_b));
    const leastVoted = byVotes.slice(0, Math.max(1, Math.ceil(byVotes.length / 2)));
    return leastVoted[Math.floor(Math.random() * leastVoted.length)].id;
  }

  let againQuery = admin
    .from("would_you_rather_trades")
    .select("id")
    .eq("status", "active")
    .eq("discord_identity_gap", false)
    .not("discord_posted_at", "is", null);
  if (categories) againQuery = againQuery.in("league_category", categories);
  const { data: again, error: againError } = await againQuery
    .order("discord_posted_at", { ascending: true })
    .limit(PICK_WINDOW);
  if (againError) throw new Error(`would_you_rather_trades read: ${againError.message}`);

  const seen = (again ?? []).filter((r) => !exclude.has(r.id));
  if (seen.length === 0) return null;
  // From the oldest quarter of that window, so a trade posted months ago comes
  // back before one posted last week, without it being the same one every time.
  const oldest = seen.slice(0, Math.max(1, Math.ceil(seen.length / 4)));
  return oldest[Math.floor(Math.random() * oldest.length)].id;
}

export interface IngestOutcome {
  checked: number;
  ingested: number;
  votesAdded: number;
  /** Polls whose voters were read by name rather than counted in the aggregate. */
  identified: number;
  /** Polls whose Discord message has been deleted, closed out unread. */
  deleted: number;
  /** Polls given up on after too long unreadable. */
  abandoned: number;
  /** Polls that are closed but whose numbers Discord has not sealed yet. */
  waiting: number;
  errors: string[];
  /**
   * The errors that are failures. The rest of `errors` are expected fallbacks:
   * no bot token, an unreadable voter list, a webhook switched off.
   */
  failures: string[];
}

/**
 * Fold every closed poll's results into its trade, exactly once each.
 *
 * TWO WAYS TO COUNT, AND THE FIRST IS TRIED FIRST.
 *   By voter. The bot reads the list of Discord users behind each answer and
 *   each one becomes a row, deduplicated by the database on
 *   (trade_id, discord_user_id). That is what makes a second vote on the same
 *   trade uncountable: the insert simply does not take.
 *
 *   By total. Discord's `answer_counts` through the webhook, which is all the
 *   webhook can see. Used when the bot cannot read the poll (not in that
 *   server, cannot view the channel, rate limited, not configured). The numbers
 *   are still right for that one poll, because Discord dedupes within a poll
 *   itself, but they carry no names, so the trade is flagged with
 *   `discord_identity_gap` and never goes to Discord again.
 *
 * Cheap when there is nothing to do: the partial index on
 * (closes_at) where results_ingested_at is null means the sweep touches only
 * the handful of polls that are actually outstanding.
 */
export async function ingestClosedPolls(
  admin: Client,
  settings: WouldYouRatherSettings,
  now: Date = new Date(),
): Promise<IngestOutcome> {
  const outcome: IngestOutcome = {
    checked: 0,
    ingested: 0,
    votesAdded: 0,
    identified: 0,
    deleted: 0,
    abandoned: 0,
    waiting: 0,
    errors: [],
    failures: [],
  };
  const fail = (message: string) => {
    outcome.errors.push(message);
    outcome.failures.push(message);
  };
  const webhookCache = new Map<string, string | null>();

  // Before the sweep, so a run that was interrupted is put right even when
  // nothing new has closed. Its own catch: a failed repair costs no poll.
  try {
    await repairRecentTallies(admin, now);
  } catch (err) {
    fail(err instanceof Error ? err.message : "Recent tallies could not be rebuilt.");
  }

  try {
    const { data: pending, error } = await admin
      .from("would_you_rather_discord_polls")
      .select(
        "id, trade_id, webhook_id, discord_message_id, discord_channel_id, answer_id_a, answer_id_b, closes_at, error",
      )
      .is("results_ingested_at", null)
      .lte("closes_at", now.toISOString())
      .order("closes_at", { ascending: true })
      .limit(25);
    if (error) {
      fail(error.message);
      return outcome;
    }

    for (const poll of pending ?? []) {
      outcome.checked += 1;

      // Nothing may sit in this sweep forever. Whatever has kept this poll
      // unreadable for a fortnight is not going to stop, and every hour it
      // stays it holds a place other polls need.
      if (now.getTime() - new Date(poll.closes_at).getTime() > INGEST_GIVE_UP_MS) {
        await closeOutPoll(admin, poll.id, 0, 0, now, {
          note: "Gave up reading this poll after 14 days; its votes were never counted.",
          reachedDiscord: Boolean(poll.discord_message_id),
          votersResolved: false,
          raw: null,
        });
        // Unlike a deleted message, this one may still exist and may still have
        // been voted on, so the trade is held back from going out again: a
        // repeat voter on a second poll would be invisible to us.
        if (poll.discord_message_id) await markIdentityGap(admin, poll.trade_id);
        outcome.abandoned += 1;
        continue;
      }

      if (!poll.discord_message_id) {
        // The post failed before Discord gave us an id, so there is nothing to
        // read. Closed out rather than retried forever, with zeroes recorded so
        // the row states plainly that it contributed nothing.
        //
        // 'error' here is load-bearing: it is what says the message never
        // landed. Correct, because nobody saw this one.
        await closeOutPoll(admin, poll.id, 0, 0, now, {
          // The send's own reason is kept when there is one.
          note: poll.error ?? "No Discord message id was recorded.",
          reachedDiscord: false,
          votersResolved: false,
          raw: null,
        });
        continue;
      }

      const webhookId = poll.webhook_id ?? settings.discord.webhook_id;
      if (!webhookId) {
        outcome.errors.push("A closed poll has no webhook to read it back through.");
        continue;
      }
      if (!webhookCache.has(webhookId)) {
        try {
          webhookCache.set(webhookId, await loadWebhookUrl(admin, webhookId));
        } catch (err) {
          // Not cached, so the next poll asks again.
          fail(err instanceof Error ? err.message : "Webhook read failed.");
          continue;
        }
      }
      const webhookUrl = webhookCache.get(webhookId) ?? null;
      if (!webhookUrl) {
        outcome.errors.push("A closed poll's webhook is missing or switched off.");
        continue;
      }

      const fetched = await fetchWebhookPoll(webhookUrl, poll.discord_message_id);
      if (!fetched.ok) {
        if (fetched.status === 404) {
          // THE MESSAGE IS GONE, which is a settled fact rather than a bad
          // moment. Somebody deleted the poll (or the webhook it was posted
          // through). Nothing was read and nothing ever will be, so the row is
          // closed out here instead of being retried every hour for the rest of
          // its life and holding a place in this very sweep while it does.
          //
          // The trade is deliberately NOT flagged with an identity gap: this
          // poll contributed nothing, so a fresh one counts each person once
          // and there is no double count to prevent.
          await closeOutPoll(admin, poll.id, 0, 0, now, {
            note: "The Discord message was deleted, so its votes could not be read.",
            reachedDiscord: true,
            votersResolved: false,
            messageDeleted: true,
          raw: null,
          });
          outcome.deleted += 1;
          continue;
        }
        // Any other failure is not evidence about the poll. Left alone so the
        // next hourly sweep tries again, exactly as Power Pulse refuses to
        // conclude anything from a failed Sleeper call. `giveUpAt` below is
        // what stops that retry running forever.
        fail(fetched.error);
        continue;
      }
      if (!fetched.poll) {
        // The message EXISTS and simply carries no readable poll, so this one
        // did reach Discord and people may well have voted on it. Closed out as
        // ingested-with-a-note rather than as an error, and flagged as
        // unidentified so the trade is never posted again: we have no way to
        // recognize anyone who voted on it.
        await closeOutPoll(admin, poll.id, 0, 0, now, {
          note: "Discord returned no poll on that message.",
          reachedDiscord: true,
          votersResolved: false,
          raw: null,
        });
        await markIdentityGap(admin, poll.trade_id);
        continue;
      }

      const closesAt = new Date(poll.closes_at);
      if (!shouldIngestNow(now, closesAt, fetched.poll.isFinalized)) {
        outcome.waiting += 1;
        continue;
      }

      // The authoritative answer ids, recorded when the poll was created. Older
      // rows predate them, so they fall back to the 1 and 2 Discord assigns in
      // practice, which is what the aggregate read has always assumed.
      const answerIdA = poll.answer_id_a ?? DEFAULT_ANSWER_ID.a;
      const answerIdB = poll.answer_id_b ?? DEFAULT_ANSWER_ID.b;

      // A missing answer id means nobody picked it, which is a zero rather than
      // an absence of data.
      const totalA = fetched.poll.counts.get(answerIdA) ?? 0;
      const totalB = fetched.poll.counts.get(answerIdB) ?? 0;

      const voters = await readPollVoters(poll.discord_channel_id, poll.discord_message_id, {
        a: answerIdA,
        b: answerIdB,
      });

      // THE CLAIM ALWAYS LANDS AS UNRESOLVED. voters_resolved is flipped to true
      // only once the voter rows are actually written (below). Claiming it as
      // resolved up front meant a failed upsert left a poll whose totals the
      // recompute skips (it is resolved) and whose rows do not exist: every
      // vote on it vanished from the tally. Unresolved is the safe resting
      // state, because the recompute then counts the poll's own totals instead.
      const claimed = await closeOutPoll(admin, poll.id, totalA, totalB, now, {
        note: voters.ok ? null : voters.reason,
        reachedDiscord: true,
        votersResolved: false,
        raw: fetched.poll.raw,
      });
      if (!claimed) continue; // Another worker got there first.

      if (voters.ok) {
        // The rows are written AFTER the claim, so only the worker that won the
        // claim writes them. Duplicates are ignored rather than treated as an
        // error, which is the whole point: a person who already has a row for
        // this trade keeps the one they have.
        const recorded = await recordDiscordVoters(admin, poll.trade_id, poll.id, voters);
        const resolved = recorded.ok ? await markPollVotersResolved(admin, poll.id) : false;
        if (recorded.ok && resolved) {
          outcome.identified += 1;
          outcome.votesAdded += recorded.added;
        } else {
          // The rows did not land, or the poll could not be marked as read by
          // voter. Either way this poll falls back to its aggregate totals, so
          // any rows it DID write are removed first (a poll counts through one
          // half of the recompute, never both), and the trade is flagged, per
          // CLAUDE.md: we no longer know who voted on it.
          const reason = recorded.ok
            ? "The voters were written but the poll could not be marked as read by voter."
            : recorded.reason;
          await removePollVoterRows(admin, poll.id);
          await notePollFallback(admin, poll.id, reason);
          fail(reason);
          await markIdentityGap(admin, poll.trade_id);
          outcome.votesAdded += totalA + totalB;
        }
      } else {
        outcome.errors.push(voters.reason);
        await markIdentityGap(admin, poll.trade_id);
        outcome.votesAdded += totalA + totalB;
      }

      try {
        await recomputeDiscordTally(admin, poll.trade_id);
      } catch (err) {
        // The poll is already closed out; repairRecentTallies rebuilds the
        // tally on a later run, so the sweep carries on.
        fail(err instanceof Error ? err.message : "Tally recompute failed.");
      }
      outcome.ingested += 1;
    }
  } catch (err) {
    fail(err instanceof Error ? err.message : "Poll ingestion failed.");
  }

  return outcome;
}

type PollVoters =
  | { ok: true; a: string[]; b: string[] }
  | { ok: false; reason: string };

/**
 * Both answers' voter lists, or one reason why neither could be read.
 *
 * All or nothing on purpose. Reading one side and failing on the other would
 * produce a lopsided tally that looks like a real result, so a partial read is
 * discarded and the poll falls back to its totals.
 */
async function readPollVoters(
  channelId: string | null,
  messageId: string,
  answerIds: { a: number; b: number },
): Promise<PollVoters> {
  if (!channelId) {
    // Posted before the channel id was captured, so there is nothing to ask.
    return { ok: false, reason: "No Discord channel id was recorded for that poll." };
  }
  if (!hasDiscordBotToken()) {
    return { ok: false, reason: "DISCORD_BOT_TOKEN is not set, so voters cannot be read." };
  }

  // Sequential rather than parallel: two reads against one Discord rate limit
  // bucket, and a burst is the thing that gets throttled.
  const a = await fetchPollAnswerVoters({ channelId, messageId, answerId: answerIds.a });
  if (!a.ok) return { ok: false, reason: a.reason };
  const b = await fetchPollAnswerVoters({ channelId, messageId, answerId: answerIds.b });
  if (!b.ok) return { ok: false, reason: b.reason };
  return { ok: true, a: a.userIds, b: b.userIds };
}

/**
 * Write one row per Discord voter, and return how many were genuinely new.
 *
 * `ignoreDuplicates` against the unique index on (trade_id, discord_user_id) is
 * what drops a repeat vote. Somebody who answered an earlier poll on this same
 * trade already has a row, so their second vote is not inserted and does not
 * move the tally, which is exactly the behavior a count could never give.
 *
 * A voter appearing under BOTH answers is dropped rather than guessed at. It
 * should be impossible (the poll is posted with allow_multiselect false), so
 * seeing it means the read is not describing what we think it is.
 */
export interface DiscordVoteRow {
  discordUserId: string;
  side: WyrSide;
}

/**
 * Turn two voter lists into the rows to write.
 *
 * Deduplicates within the read as well as across it. A voter under BOTH answers
 * is dropped rather than guessed at: the poll is posted with
 * `allow_multiselect: false`, so it should be impossible, and seeing it means
 * the read is not describing what we think it is. A voter listed twice under
 * the same answer keeps one row, because Discord paginating oddly should not
 * turn one person into two votes before the database ever sees them.
 */
export function discordVoteRows(voters: { a: string[]; b: string[] }): {
  rows: DiscordVoteRow[];
  dropped: string[];
} {
  const bSide = new Set(voters.b);
  const dropped = Array.from(new Set(voters.a.filter((id) => bSide.has(id))));
  const drop = new Set(dropped);

  const rows: DiscordVoteRow[] = [];
  const claimed = new Set<string>();
  for (const [side, ids] of [
    ["a", voters.a],
    ["b", voters.b],
  ] as const) {
    for (const id of ids) {
      if (drop.has(id) || claimed.has(id)) continue;
      claimed.add(id);
      rows.push({ discordUserId: id, side });
    }
  }
  return { rows, dropped };
}

async function recordDiscordVoters(
  admin: Client,
  tradeId: string,
  pollId: string,
  voters: { a: string[]; b: string[] },
): Promise<{ ok: true; added: number } | { ok: false; reason: string }> {
  const { rows, dropped } = discordVoteRows(voters);
  if (dropped.length > 0) {
    console.warn(
      `[would-you-rather] ${dropped.length} Discord voters appear under both answers; dropping them`,
    );
  }
  if (rows.length === 0) return { ok: true, added: 0 };

  const { data, error } = await admin
    .from("would_you_rather_discord_votes")
    .upsert(
      rows.map((r) => ({
        trade_id: tradeId,
        poll_id: pollId,
        discord_user_id: r.discordUserId,
        side: r.side,
      })),
      { onConflict: "trade_id,discord_user_id", ignoreDuplicates: true },
    )
    .select("id");
  if (error) {
    console.warn("[would-you-rather] could not record Discord voters", error.message);
    return { ok: false, reason: "The Discord voters could not be recorded." };
  }
  return { ok: true, added: data?.length ?? 0 };
}

/**
 * Flip a claimed poll to read-by-voter, once its rows exist. Guarded on the
 * poll still being unresolved. Returns whether the flip landed.
 */
async function markPollVotersResolved(admin: Client, pollId: string): Promise<boolean> {
  const { data, error } = await admin
    .from("would_you_rather_discord_polls")
    .update({ voters_resolved: true })
    .eq("id", pollId)
    .eq("voters_resolved", false)
    .select("id");
  if (error) {
    console.warn("[would-you-rather] could not mark a poll as read by voter", error.message);
    return false;
  }
  return (data?.length ?? 0) > 0;
}

/**
 * Remove the voter rows this poll wrote, when it is falling back to its
 * totals. Only rows carrying THIS poll's id go: a person whose row came from an
 * earlier poll on the same trade kept that row (the upsert ignores
 * duplicates), and that earlier poll is the one it counts through.
 */
async function removePollVoterRows(admin: Client, pollId: string): Promise<boolean> {
  const { error } = await admin.from("would_you_rather_discord_votes").delete().eq("poll_id", pollId);
  if (error) {
    console.warn("[would-you-rather] could not remove a fallen-back poll's voter rows", error.message);
  }
  return !error;
}

/** How far back a run rebuilds the tallies of the polls already counted. */
const REPAIR_WINDOW_MS = 26 * 3_600_000;

/** A poll claimed this recently may still be in another worker's hands. */
const REPAIR_GRACE_MS = 10 * 60_000;

/**
 * Put right what an interrupted count left behind.
 *
 * A poll is closed out before its votes reach the trade, so a run that stopped
 * in between never looks at it again. Every trade with a poll counted in the
 * last day is recomputed, which is safe because a tally is rebuilt and never
 * added to. A counted poll that is still unresolved counts through its totals,
 * so any voter rows it managed to write go first (one half of the recompute,
 * never both) and its trade is flagged. Polls closed as 'deleted' or 'error'
 * are left out: nobody is counted on them, so they are not flagged.
 */
async function repairRecentTallies(admin: Client, now: Date): Promise<void> {
  const recent = await fetchAllRows("wyr discord recent polls", (from, to) =>
    admin
      .from("would_you_rather_discord_polls")
      .select("id, trade_id, voters_resolved")
      .eq("status", "ingested")
      .gte("results_ingested_at", new Date(now.getTime() - REPAIR_WINDOW_MS).toISOString())
      .lt("results_ingested_at", new Date(now.getTime() - REPAIR_GRACE_MS).toISOString())
      .order("id", { ascending: true })
      .range(from, to),
  );

  const trades = new Set<string>();
  const blocked = new Set<string>();
  for (const poll of recent) {
    trades.add(poll.trade_id);
    if (poll.voters_resolved) continue;
    // Rows that could not be removed would be counted on top of the totals.
    if (!(await removePollVoterRows(admin, poll.id))) blocked.add(poll.trade_id);
    await markIdentityGap(admin, poll.trade_id);
  }

  let failure: unknown = null;
  for (const tradeId of trades) {
    if (blocked.has(tradeId)) continue;
    try {
      await recomputeDiscordTally(admin, tradeId);
    } catch (err) {
      failure = err;
    }
  }
  if (failure) throw failure;
  if (blocked.size > 0) throw new Error("A poll's voter rows could not be removed.");
}

/** Record on the poll row why it fell back to its totals. */
async function notePollFallback(admin: Client, pollId: string, reason: string): Promise<void> {
  const { error } = await admin
    .from("would_you_rather_discord_polls")
    .update({ error: reason.slice(0, 500) })
    .eq("id", pollId);
  if (error) {
    console.warn("[would-you-rather] could not note a poll fallback", error.message);
  }
}

/**
 * Mark a trade as one whose Discord votes are not fully attributable.
 *
 * It can never be posted again. Some of its votes are known only as a total, so
 * a person who voted on that poll would be invisible on the next one and would
 * be counted a second time.
 */
async function markIdentityGap(admin: Client, tradeId: string): Promise<void> {
  const { error } = await admin
    .from("would_you_rather_trades")
    .update({ discord_identity_gap: true })
    .eq("id", tradeId);
  if (error) {
    console.warn("[would-you-rather] could not flag an identity gap", error.message);
  }
}

/**
 * Claim a poll for ingestion and record its numbers.
 *
 * The `.is("results_ingested_at", null)` filter is the claim: two workers
 * racing on the same poll, only one of them matches a row, and only that one
 * goes on to touch the tally. Returns whether this caller won.
 *
 * THE FINAL STATUS DECIDES WHETHER THE TRADE CAN GO OUT AGAIN, which is why
 * `reachedDiscord` is a separate flag from `note` rather than inferred from it.
 * The partial unique index in migration 0230 excludes 'error' rows, so marking
 * a poll 'error' hands its trade back to the pool. That is right when the
 * message never reached Discord and wrong the moment it did: people may have
 * voted, and their votes would be counted again alongside a second poll's.
 * A poll that reached Discord therefore closes as 'ingested' whatever went
 * wrong afterwards, with the note saying what.
 */
export interface PollCloseOutcome {
  /** What went wrong, or null when nothing did. Written to `error`. */
  note: string | null;
  /** Whether Discord accepted the message. See the note on closeOutPoll. */
  reachedDiscord: boolean;
  /** Whether this poll's voters were read by name rather than only counted. */
  votersResolved: boolean;
  /** Whether the message itself is gone from Discord. */
  messageDeleted?: boolean;
}

/**
 * The terminal status for a poll. Three honest answers, and they are different.
 *
 * 'deleted' when the message is gone from Discord. Nothing was read and nothing
 * ever will be, so calling it 'ingested' would claim we counted something and
 * 'error' would blame the post for a message somebody removed afterwards.
 *
 * 'error' ONLY when the message never reached Discord, so the row reads as an
 * attempt nobody saw.
 *
 * 'ingested' otherwise, including when the message reached Discord and the read
 * went badly afterwards; the note carries what happened. Calling that an error
 * would misdescribe a poll real people voted on.
 *
 * Whether its trade may go out again is a SEPARATE question, answered by
 * `voters_resolved` and the trade's `discord_identity_gap`, not by this.
 */
export function pollCloseStatus(
  outcome: PollCloseOutcome,
): "ingested" | "error" | "deleted" {
  if (outcome.messageDeleted) return "deleted";
  return outcome.note && !outcome.reachedDiscord ? "error" : "ingested";
}

async function closeOutPoll(
  admin: Client,
  pollId: string,
  votesA: number,
  votesB: number,
  now: Date,
  outcome: PollCloseOutcome & {
    /** Discord's raw poll object. Preserved verbatim; never modified after. */
    raw: unknown;
  },
): Promise<boolean> {
  const { data } = await admin
    .from("would_you_rather_discord_polls")
    .update({
      results_ingested_at: now.toISOString(),
      // The totals are recorded even when the voters were read by name. They
      // are Discord's own figure, they are the audit trail for the per-voter
      // rows, and a disagreement between the two is worth being able to see.
      ingested_votes_a: votesA,
      ingested_votes_b: votesB,
      voters_resolved: outcome.votersResolved,
      status: pollCloseStatus(outcome),
      error: outcome.note?.slice(0, 500) ?? null,
      metadata: (outcome.raw ?? null) as never,
    })
    .eq("id", pollId)
    .is("results_ingested_at", null)
    .select("id");
  return (data?.length ?? 0) > 0;
}

/**
 * Recompute a trade's Discord totals from scratch, from both kinds of evidence.
 *
 * One distinct person per row where the voters were read by name, plus the raw
 * totals from any poll we could only count. The two halves cannot overlap: a
 * poll contributes to one or the other, never both.
 *
 * RECOMPUTED, NEVER INCREMENTED. Running this twice, running it after a poll
 * row is corrected by hand, or two workers running it at once all land on the
 * same number. An increment is the version that quietly doubles a tally.
 *
 * The per-voter half is where the guarantee lives: the rows are deduplicated by
 * the database on (trade_id, discord_user_id), so somebody who answered two
 * polls on the same trade is one row and counts once.
 */
async function recomputeDiscordTally(admin: Client, tradeId: string): Promise<void> {
  // Paged: a trade can pass 1000 voters, and a capped read would write a capped
  // tally. Either read failing throws before the write, so a stored tally is
  // never replaced by one built from partial evidence.
  const [voters, counted] = await Promise.all([
    fetchAllRows(`wyr discord voters ${tradeId}`, (from, to) =>
      admin
        .from("would_you_rather_discord_votes")
        .select("side")
        .eq("trade_id", tradeId)
        .order("id", { ascending: true })
        .range(from, to),
    ),
    // Only the polls that were NOT read by voter. Adding a resolved poll's
    // totals on top of its own rows would count every one of its voters twice.
    fetchAllRows(`wyr discord counted polls ${tradeId}`, (from, to) =>
      admin
        .from("would_you_rather_discord_polls")
        .select("ingested_votes_a, ingested_votes_b")
        .eq("trade_id", tradeId)
        .eq("voters_resolved", false)
        .not("results_ingested_at", "is", null)
        .order("id", { ascending: true })
        .range(from, to),
    ),
  ]);

  const { a, b } = discordTally(voters, counted);

  const { error } = await admin
    .from("would_you_rather_trades")
    .update({ discord_votes_a: a, discord_votes_b: b })
    .eq("id", tradeId);
  if (error) throw new Error(`would_you_rather_trades tally write: ${error.message}`);
}

/**
 * One distinct person per identified row, plus the raw totals from the polls
 * that could only be counted.
 *
 * Separated out because it is the arithmetic the whole feature rests on and it
 * is worth being able to test without a database. The two inputs cannot
 * overlap: a poll is either read by voter or counted, and only the counted ones
 * are passed in here.
 */
export function discordTally(
  identified: Array<{ side: string | null }>,
  counted: Array<{ ingested_votes_a: number | null; ingested_votes_b: number | null }>,
): { a: number; b: number } {
  let a = 0;
  let b = 0;
  for (const row of identified) {
    if (row.side === "a") a += 1;
    else if (row.side === "b") b += 1;
  }
  for (const row of counted) {
    a += row.ingested_votes_a ?? 0;
    b += row.ingested_votes_b ?? 0;
  }
  return { a, b };
}

/**
 * Every Discord vote across the pool: the sum of each trade's recomputed
 * Discord totals. Those totals already count one person once per trade (see
 * recomputeDiscordTally), so summing them adds no double count of its own.
 */
export function sumDiscordVotes(
  rows: Array<{ discord_votes_a: number | null; discord_votes_b: number | null }>,
): number {
  let total = 0;
  for (const row of rows) {
    total += Math.max(0, row.discord_votes_a ?? 0) + Math.max(0, row.discord_votes_b ?? 0);
  }
  return total;
}

export type { LoadedRound };
