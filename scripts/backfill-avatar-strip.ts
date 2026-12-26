/**
 * One-time cleanup of profile pictures uploaded before the browser redrew them
 * (audit 232 and 1047). Each picture a member's profile points at is redrawn
 * without hidden data at 256 by 256 or smaller, saved under a new name, read
 * back, and only then is the profile pointed at it and the old file removed.
 *
 * avatar_path is a column the member can write, so a path outside that member's
 * own folder is reported and left alone.
 *
 * NOT SCHEDULED. Idempotent: a picture that is already clean is skipped. It
 * only reports what it would do unless --apply is given.
 *
 *   npx tsx --env-file=.env.local scripts/backfill-avatar-strip.ts
 *   npx tsx --env-file=.env.local scripts/backfill-avatar-strip.ts --apply
 */

import { pathToFileURL } from "node:url";
import sharp from "sharp";
import { getServiceClient } from "./_supabase";
import { AVATAR_SIZE } from "../lib/avatar-image";
import { stripAvatar } from "../lib/avatar-strip";

const BUCKET = "user-avatars";
const PAGE = 500;

function isOwnPath(userId: string, path: string): boolean {
  const name = path.slice(userId.length + 1);
  return path.startsWith(`${userId}/`) && name !== "" && name !== ".." && !name.includes("/");
}

async function describe(picture: Buffer): Promise<string> {
  const meta = await sharp(picture).metadata();
  return `${meta.width} by ${meta.pageHeight ?? meta.height}, ${picture.length} bytes`;
}

export async function run(
  supabase: ReturnType<typeof getServiceClient>,
  apply: boolean,
  log: (line: string) => void = console.log,
) {
  const rows: { user_id: string; avatar_path: string }[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from("user_preferences")
      .select("user_id, avatar_path")
      .not("avatar_path", "is", null)
      .order("user_id")
      .range(from, from + PAGE - 1);
    if (error) throw error;
    for (const row of data) {
      if (row.avatar_path) rows.push({ user_id: row.user_id, avatar_path: row.avatar_path });
    }
    if (data.length < PAGE) break;
  }

  const download = async (path: string) => {
    const file = await supabase.storage.from(BUCKET).download(path);
    if (file.error) throw file.error;
    return Buffer.from(await file.data.arrayBuffer());
  };
  const remove = async (path: string) => {
    const removed = await supabase.storage.from(BUCKET).remove([path]);
    if (removed.error) throw removed.error;
  };

  const totals = { checked: rows.length, changed: 0, skipped: 0, failed: 0 };
  for (const { user_id, avatar_path: oldPath } of rows) {
    if (!isOwnPath(user_id, oldPath)) {
      totals.skipped += 1;
      log(`SKIPPED, not in the member's own folder: member ${user_id}, path ${oldPath}`);
      continue;
    }
    try {
      const old = await download(oldPath);
      const clean = await stripAvatar(old);
      if (!clean) continue;

      const path = `${user_id}/avatar-${Date.now()}.webp`;
      log(
        `${apply ? "Redrawing" : "Would redraw"}: ${oldPath} (${await describe(old)}) ` +
          `as ${path} (${await describe(clean)})`,
      );
      if (!apply) {
        totals.changed += 1;
        continue;
      }

      const upload = await supabase.storage
        .from(BUCKET)
        .upload(path, clean, { contentType: "image/webp" });
      if (upload.error) throw upload.error;

      // The old file goes only once the new one reads back as a small picture.
      const stored = await sharp(await download(path)).metadata();
      if (!stored.width || !stored.height || Math.max(stored.width, stored.height) > AVATAR_SIZE) {
        throw new Error(`the new file ${path} did not read back correctly`);
      }

      // Only if the member has not uploaded another picture in the meantime.
      const saved = await supabase
        .from("user_preferences")
        .update({ avatar_path: path, updated_at: new Date().toISOString() })
        .eq("user_id", user_id)
        .eq("avatar_path", oldPath)
        .select("user_id");
      if (saved.error) throw saved.error;
      if (saved.data.length > 0) {
        await remove(oldPath);
        totals.changed += 1;
      } else {
        await remove(path);
        log(`Left alone, the member changed their picture: ${oldPath}`);
      }
    } catch (error) {
      totals.failed += 1;
      log(`FAILED for ${oldPath}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  log(
    `${totals.checked} pictures checked, ${totals.changed} ${apply ? "redrawn" : "would be redrawn"}, ` +
      `${totals.skipped} skipped, ${totals.failed} failed.`,
  );
  return totals;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  run(getServiceClient(), process.argv.includes("--apply"))
    .then((totals) => {
      if (totals.failed > 0) process.exitCode = 1;
    })
    .catch((error) => {
      console.error(error);
      process.exitCode = 1;
    });
}
