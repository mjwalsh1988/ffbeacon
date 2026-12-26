/**
 * The server side twin of lib/avatar-image.ts, for pictures stored before the
 * browser redrew them (audit 232). Used by scripts/backfill-avatar-strip.ts.
 */

import sharp from "sharp";
import { AVATAR_SIZE } from "./avatar-image";

/**
 * The stored picture redrawn as a WebP with no hidden data, or null when it is
 * already small enough and carries none.
 */
export async function stripAvatar(input: Buffer): Promise<Buffer | null> {
  const meta = await sharp(input).metadata();
  const width = meta.width ?? 0;
  const height = meta.pageHeight ?? meta.height ?? 0;
  // comments are PNG text chunks, which can hold a position in words.
  const hidden = meta.exif || meta.xmp || meta.iptc || meta.comments?.length;
  const clean = !hidden && width <= AVATAR_SIZE && height <= AVATAR_SIZE;
  if (clean) return null;

  // Only the first frame of an animation is read. The rotation flag is applied
  // to the pixels, and sharp writes no metadata unless asked to.
  const upright = await sharp(input).autoOrient().png().toBuffer({ resolveWithObject: true });
  const size = Math.min(AVATAR_SIZE, upright.info.width, upright.info.height);
  return sharp(upright.data).resize(size, size, { fit: "cover" }).webp({ quality: 90 }).toBuffer();
}
