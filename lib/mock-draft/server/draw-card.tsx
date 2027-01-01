/**
 * Drawing a draft card as a PNG, for the public addresses and the member's own.
 *
 * Owns loading the photos and team marks, the size of each picture, and the header
 * that says in words what was drawn. One photo that fails never costs the picture.
 */

import "server-only";
import { ImageResponse } from "next/og";
import { DraftCardStory, DraftCardWide, STORY_SIZE, teamMarkKey } from "@/components/mock-draft/share/draft-card-image";
import { nflTeamLogoUrl } from "@/components/nfl-team-logo";
import { loadRemoteImages, sleeperPlayerImageUrl } from "@/lib/og/assets";
import { OG_SIZE, ogResponseOptions } from "@/lib/og/brand";
import { encodePictureDescription, PICTURE_DESCRIPTION_HEADER } from "@/lib/picture-description";
import { bestSteal, draftCardDescription, type DraftCardData } from "../draft-card";

export type DraftCardPicture = "wide" | "story";

async function loadCardImages(card: DraftCardData): Promise<Record<string, string | null>> {
  const urls = new Map<string, string | null>();
  const steal = bestSteal(card);
  const starters = card.starters.flatMap((spot) => (spot.player ? [spot.player] : []));
  // The best steal has a tile even from the bench.
  for (const player of steal ? [...starters, steal.player] : starters) {
    urls.set(player.playerId, sleeperPlayerImageUrl(player.sleeperId, player.position));
    if (player.nflTeam) urls.set(teamMarkKey(player.nflTeam), nflTeamLogoUrl(player.nflTeam));
  }
  const loaded = await loadRemoteImages([...urls.values()]);
  return Object.fromEntries([...urls.keys()].map((key, index) => [key, loaded[index]]));
}

export async function drawDraftCard(
  card: DraftCardData,
  picture: DraftCardPicture,
  cacheControl: string,
): Promise<ImageResponse> {
  const images = await loadCardImages(card);
  const Picture = picture === "story" ? DraftCardStory : DraftCardWide;
  const image = new ImageResponse(<Picture card={card} images={images} />, {
    ...ogResponseOptions(cacheControl),
    ...(picture === "story" ? STORY_SIZE : OG_SIZE),
  });
  image.headers.set(PICTURE_DESCRIPTION_HEADER, encodePictureDescription(draftCardDescription(card)));
  return image;
}
