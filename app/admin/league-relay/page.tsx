import type { Metadata } from "next";
import { requireAdmin } from "@/lib/admin-auth";
import { createAdminClient } from "@/lib/supabase/server";
import { formatEastern, formatRelative } from "@/lib/datetime";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { loadLeagueRelaySettings } from "@/lib/league-relay/settings";
import { RELAY_MESSAGE_LABEL } from "@/lib/league-relay/default-settings";
import { mayHaveArrived } from "@/lib/league-relay/delivery";
import { RetryPostButton } from "./retry-post-button";
import {
  RelaySettingsManager,
  type WebhookOption,
} from "./relay-settings-manager";
import {
  CommunityLeagueManager,
  type CommunityLeagueView,
} from "./community-league-manager";

export const metadata: Metadata = { title: "League Relay" };
export const dynamic = "force-dynamic";

const RECENT_POSTS = 25;

export default async function LeagueRelayPage() {
  await requireAdmin("/admin/league-relay");
  const admin = createAdminClient();

  const [settings, webhookRes, communityRes, settingsRowRes, postsRes] = await Promise.all([
    loadLeagueRelaySettings(admin),
    admin
      .from("discord_webhooks")
      .select("id, label, is_active")
      .order("created_at", { ascending: true }),
    admin
      .from("community_leagues")
      .select(
        "id, league_id, sleeper_league_id, label, is_active, watermark_at, last_synced_at, sync_status, sync_detail, leagues(name, season, total_rosters)",
      )
      .order("created_at", { ascending: true }),
    admin.from("league_relay_settings").select("updated_at").eq("id", "global").maybeSingle(),
    admin
      .from("league_relay_posts")
      .select("id, league_id, message_type, status, week, error, payload, created_at, posted_at")
      .neq("status", "reserved")
      .order("created_at", { ascending: false })
      .limit(RECENT_POSTS),
  ]);

  // The webhook URL is a secret and never leaves the server. Only the label and
  // the active flag cross to the client.
  const webhooks: WebhookOption[] = (webhookRes.data ?? []).map((w) => ({
    id: w.id,
    label: w.label,
    isActive: w.is_active,
  }));

  // Posts in the last seven days, per league. One grouped read rather than one
  // per row, so a page with twenty leagues still makes one query.
  const since = new Date(Date.now() - 7 * 24 * 3_600_000).toISOString();
  const recentCounts = await fetchAllRows("league relay post counts", (from, to) =>
    admin
      .from("league_relay_posts")
      .select("league_id")
      .eq("status", "posted")
      .gte("created_at", since)
      .order("id", { ascending: true })
      .range(from, to),
  );
  const postCounts = new Map<string, number>();
  for (const row of recentCounts) {
    postCounts.set(row.league_id, (postCounts.get(row.league_id) ?? 0) + 1);
  }

  const leagues: CommunityLeagueView[] = (communityRes.data ?? []).map((c) => {
    const joined = (c as { leagues?: { name?: string; season?: number; total_rosters?: number } })
      .leagues;
    return {
      id: c.id,
      leagueRowId: c.league_id,
      sleeperLeagueId: c.sleeper_league_id,
      name: joined?.name ?? c.sleeper_league_id,
      label: c.label,
      season: joined?.season ?? null,
      totalRosters: joined?.total_rosters ?? null,
      isActive: c.is_active,
      watermarkAt: c.watermark_at,
      lastSyncedAt: c.last_synced_at,
      syncStatus: c.sync_status,
      syncDetail: c.sync_detail,
      postsLast7Days: postCounts.get(c.league_id) ?? 0,
    };
  });

  const posts = postsRes.data ?? [];
  const leagueNames = new Map(leagues.map((l) => [l.leagueRowId, l.label ?? l.name]));

  return (
    <div className="space-y-10">
      <header>
        <p className="ss-kicker">
          League Relay
        </p>
        <h1 className="ss-display text-[clamp(40px,5vw,64px)] mt-1">
          Community leagues in Discord
        </h1>
        <p className="mt-2 max-w-3xl text-sm text-ink-muted">
          A community league resyncs every fifteen minutes instead of only when somebody
          opens it, and what changes gets written up and posted. Trades run through Signal
          Check and the trade impact model; waiver claims through the projections and the
          market; matchups through the same Power Pulse numbers the league page shows.
          Everything is off until you turn it on and choose a channel.
        </p>
      </header>

      <section aria-labelledby="leagues-heading" className="space-y-4">
        <h2 id="leagues-heading" className="ss-display text-[clamp(24px,3vw,32px)]">
          Leagues
        </h2>
        <CommunityLeagueManager leagues={leagues} />
      </section>

      <section aria-labelledby="settings-heading" className="space-y-4">
        <h2 id="settings-heading" className="ss-display text-[clamp(24px,3vw,32px)]">
          Settings
        </h2>
        {webhooks.length === 0 && (
          <p className="text-sm text-ink-muted border-t border-line-soft pt-3">
            No Discord webhooks are configured yet. Add one at System Settings, Discord
            webhooks, then come back and point each message type at a channel.
          </p>
        )}
        <RelaySettingsManager
          initialSettings={settings}
          webhooks={webhooks}
          lastUpdated={
            settingsRowRes.data?.updated_at ? formatEastern(settingsRowRes.data.updated_at) : null
          }
        />
      </section>

      <section aria-labelledby="log-heading" className="space-y-4">
        <h2 id="log-heading" className="ss-display text-[clamp(24px,3vw,32px)]">
          Recent messages
        </h2>
        <p className="max-w-3xl text-sm text-ink-muted">
          Every message the relay claimed, whether or not it reached Discord. A row that
          says skipped or failed is the honest record of a message that did not go out, and
          the reason is next to it. The exact text sent is kept on each row, so a complaint
          about a writeup can be answered with what was actually said.
        </p>
        <p className="max-w-3xl text-sm text-ink-muted">
          Allow retry removes a failed row so that a later run can send the message again.
          A trade or claim is only sent while it is inside the age window, and a preview or
          recap only inside its scheduled window.
        </p>
        {posts.length === 0 ? (
          <p className="text-sm text-ink-muted border-t border-line-soft pt-4">
            Nothing yet.
          </p>
        ) : (
          <div className="overflow-x-auto ss-scroll">
            <table className="ss-table w-full min-w-[36rem] text-left">
              <caption className="sr-only">
                The {posts.length} most recent relay messages, newest first
              </caption>
              <thead>
                <tr className="text-xs uppercase tracking-wider text-ink-subtle">
                  <th scope="col">
                    When
                  </th>
                  <th scope="col">
                    League
                  </th>
                  <th scope="col">
                    Type
                  </th>
                  <th scope="col">
                    Status
                  </th>
                  <th scope="col">
                    What was said
                  </th>
                </tr>
              </thead>
              <tbody>
                {posts.map((post) => {
                  const payload = post.payload as { title?: string } | null;
                  const type =
                    RELAY_MESSAGE_LABEL[
                      post.message_type as keyof typeof RELAY_MESSAGE_LABEL
                    ] ?? post.message_type;
                  const league = leagueNames.get(post.league_id) ?? "Removed league";
                  return (
                    <tr key={post.id} className="align-top">
                      <td className="text-xs text-ink-subtle">
                        {formatRelative(post.posted_at ?? post.created_at)}
                      </td>
                      <td className="text-xs text-ink-muted">
                        {league}
                      </td>
                      <td className="text-xs text-ink-muted">
                        {type}
                        {post.week ? ` (wk ${post.week})` : ""}
                      </td>
                      <td className="text-xs">
                        <StatusBadge status={post.status} />
                      </td>
                      <td className="text-xs text-ink-muted">
                        <p>{payload?.title ?? "No message was built."}</p>
                        {post.error && <p className="mt-1 break-words">{post.error}</p>}
                        {post.status === "error" && (
                          <RetryPostButton
                            postId={post.id}
                            label={`${type}, ${league}, ${payload?.title ?? "no message built"}`}
                            mayHaveArrived={mayHaveArrived(post.error)}
                          />
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

/**
 * The status, as a word rather than only a color.
 *
 * Color alone fails at WCAG 1.4.1 and fails anybody reading this in a
 * screen reader, and "skipped" versus "failed" is precisely the distinction an
 * admin is scanning for.
 */
function StatusBadge({ status }: { status: string }) {
  const tone =
    status === "posted"
      ? "ss-tag"
      : status === "error"
        ? "ss-tag ss-tag-flare"
        : "border-line text-ink-subtle";
  const label =
    status === "posted"
      ? "Posted"
      : status === "error"
        ? "Failed"
        : status === "skipped"
          ? "Skipped"
          : "Claimed";
  return (
    <span className={`ss-tag ${tone}`}>
      {label}
    </span>
  );
}
