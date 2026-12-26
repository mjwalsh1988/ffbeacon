/**
 * One-time correction of stored Relay status badges. RUN IT ONCE. NEVER
 * scheduled. A later run would undo what the owner has chosen since.
 *
 * It only REMOVES a badge its source post does not state, with the same check
 * new Relays go through (lib/relays/availability-evidence.ts). The one
 * exception is HAND_SET below: fourteen recent reports whose source posts were
 * read by a person, which get the right value.
 *
 * It writes relays.availability and nothing else: updated_at, the headline, Discord and email are all left alone.
 * Dry run is the DEFAULT; nothing is written without --apply. Old values are
 * saved first, to ffbeacon-relay-status-badges/ in the system temp folder, so
 * the working tree stays clean.
 *
 * Needs migration 0430. Run it before setting any badge by hand in the admin,
 * because a badge the post does not state is removed here whoever chose it,
 * and the fourteen HAND_SET rows are put back to the values below.
 *
 *   npx tsx --env-file=.env.local scripts/fix-relay-status-badges.ts
 *   npx tsx --env-file=.env.local scripts/fix-relay-status-badges.ts --apply
 */

import { mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { getServiceClient } from "./_supabase";
import { availabilityIsStated } from "../lib/relays/availability-evidence";
import type { RelayAvailability } from "../lib/relays/types";
import type { Json } from "../lib/database.types";

const HAND_SET: Record<string, RelayAvailability> = {
  "lions-amon-ra-st-brown-rib-injury-practice": "practice_dnp",
  "cardinals-activate-jeremiyah-love-53-man-roster": "activated",
  "49ers-evans-samuel-not-practicing-injuries": "practice_dnp",
  "jeremiyah-love-activated-cardinals-53-man-roster": "practice_limited",
  "joe-milton-season-over-high-ankle-sprain-tanner-mckee": "out_season",
  "cowboys-ferguson-knee-surgery-revel-finger": "out_season",
  "colston-loveland-full-participant-packers": "practice_full",
  "trevor-lawrence-full-participant-practice-sunday-cowboys": "practice_full",
  "49ers-open-practice-window-isaac-guerendo": "return_designated",
  "rams-davante-adams-21-day-practice-window-seahawks": "return_designated",
  "watson-jacobs-clear-injury-report-packers-bears": "no_designation",
  "bears-thieneman-cleared-concussion-protocol-packers": "no_designation",
  "seahawks-elevate-rb-joe-mixon": "elevated",
  "rudolph-out-hamstring-howard-starter": "sidelined",
};

const PAGE = 1000;
const ID_BATCH = 150;

interface StoredRelay {
  id: string;
  slug: string;
  status: string;
  availability: string | null;
  news_ingestions: { text: string | null; quoted: Json; retweeted: Json } | null;
}

const SELECT = "id, slug, status, availability, news_ingestions!ingestion_id(text, quoted, retweeted)";

function embeddedText(value: Json | undefined): string | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const text = (value as { text?: unknown }).text;
  return typeof text === "string" ? text : null;
}

async function main(): Promise<void> {
  const apply = process.argv.includes("--apply");
  const admin = getServiceClient();

  const { count, error: countError } = await admin
    .from("relays")
    .select("id", { count: "exact", head: true })
    .neq("availability", "none");
  if (countError || count === null) throw new Error(`count failed: ${countError?.message ?? "no count"}`);

  const rows: StoredRelay[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await admin
      .from("relays")
      .select(SELECT)
      .neq("availability", "none")
      .order("id", { ascending: true })
      .range(from, from + PAGE - 1);
    if (error || !data) throw new Error(`relay read failed: ${error?.message ?? "no rows"}`);
    rows.push(...(data as unknown as StoredRelay[]));
    if (data.length < PAGE) break;
  }
  if (rows.length !== count) throw new Error(`read ${rows.length} relays of ${count}; run it again`);

  // A hand-set report may hold no badge today, so it is read by address too.
  const { data: named, error: namedError } = await admin.from("relays").select(SELECT).in("slug", Object.keys(HAND_SET));
  if (namedError || !named) throw new Error(`hand-set read failed: ${namedError?.message ?? "no rows"}`);
  const byId = new Map(rows.map((r) => [r.id, r]));
  for (const r of named as unknown as StoredRelay[]) byId.set(r.id, r);
  const found = new Set((named as unknown as StoredRelay[]).map((r) => r.slug));
  for (const slug of Object.keys(HAND_SET)) if (!found.has(slug)) console.log(`NOT FOUND, not changed: ${slug}`);

  // The primary players' names, for the quoted-post rule.
  const ids = [...byId.keys()];
  const primary = new Map<string, string[]>();
  for (let i = 0; i < ids.length; i += ID_BATCH) {
    const batch = ids.slice(i, i + ID_BATCH);
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await admin
        .from("relay_players")
        .select("relay_id, players(full_name, first_name, last_name)")
        .in("relay_id", batch)
        .eq("is_primary", true)
        .order("relay_id", { ascending: true })
        .order("player_id", { ascending: true })
        .range(from, from + PAGE - 1);
      if (error || !data) throw new Error(`player read failed: ${error?.message ?? "no rows"}`);
      for (const link of data) {
        const p = link.players as unknown as { full_name: string | null; first_name: string | null; last_name: string | null } | null;
        const name = p?.full_name ?? `${p?.first_name ?? ""} ${p?.last_name ?? ""}`.trim();
        if (name) primary.set(link.relay_id, [...(primary.get(link.relay_id) ?? []), name]);
      }
      if (data.length < PAGE) break;
    }
  }

  const changes: Array<{ id: string; slug: string; status: string; old: string; next: string; post: string }> = [];
  for (const r of byId.values()) {
    const old = r.availability ?? "none";
    const post = r.news_ingestions;
    let next = old;
    if (Object.hasOwn(HAND_SET, r.slug)) {
      next = HAND_SET[r.slug];
    } else if (old !== "none") {
      // Without the source post there is nothing to judge, so the badge stays.
      if (!post) {
        console.log(`no source post, left as it is: ${r.slug}`);
        continue;
      }
      const stated = availabilityIsStated(old, {
        text: post.text,
        quotedText: embeddedText(post.quoted),
        retweetedText: embeddedText(post.retweeted),
        primaryPlayerNames: primary.get(r.id) ?? [],
      });
      if (!stated) next = "none";
    }
    if (next !== old) {
      changes.push({ id: r.id, slug: r.slug, status: r.status, old, next, post: (post?.text ?? "").replace(/\s+/g, " ").slice(0, 120) });
    }
  }

  changes.sort((a, b) => a.old.localeCompare(b.old) || a.slug.localeCompare(b.slug));
  for (const c of changes) console.log(`${c.status}\t${c.slug}\t${c.old} -> ${c.next}\t${c.post}`);

  const tally = new Map<string, { all: number; published: number }>();
  for (const c of changes) {
    const key = `${c.old} -> ${c.next}`;
    const t = tally.get(key) ?? { all: 0, published: 0 };
    tally.set(key, { all: t.all + 1, published: t.published + (c.status === "published" ? 1 : 0) });
  }
  console.log(`\nRelays with a badge: ${count}. Rows to change: ${changes.length} (${changes.filter((c) => c.status === "published").length} published).`);
  for (const [key, t] of [...tally].sort()) console.log(`  ${key}: ${t.all} (${t.published} published)`);

  if (!apply) {
    console.log("\nDry run. Nothing was written. Add --apply to write.");
    return;
  }
  if (changes.length === 0) return;

  const folder = join(tmpdir(), "ffbeacon-relay-status-badges");
  mkdirSync(folder, { recursive: true });
  const backup = join(folder, `before-${new Date().toISOString().replace(/[:.]/g, "-")}.json`);
  writeFileSync(
    backup,
    JSON.stringify(changes.map(({ id, slug, old, next }) => ({ id, slug, old, next })), null, 1),
  );
  console.log(`Old values saved to ${backup}`);
  console.log("The temp folder can be cleared. Copy that file somewhere lasting today.");

  let written = 0;
  for (const c of changes) {
    const { data, error } = await admin
      .from("relays")
      .update({ availability: c.next })
      .eq("id", c.id)
      .eq("availability", c.old)
      .select("id");
    if (error) throw new Error(`update failed at ${c.slug} after ${written} rows: ${error.message}`);
    written += data?.length ?? 0;
  }
  console.log(`Rows written: ${written} of ${changes.length}.`);
  console.log(
    "Caches: none to clear by hand. Relay pages and feeds read the database each time; the home page news and the Brief pages that quote a Relay refresh within 5 minutes.",
  );
  if (written !== changes.length) {
    process.exitCode = 1;
    console.log("Some rows changed while this ran. Run the dry run again.");
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
