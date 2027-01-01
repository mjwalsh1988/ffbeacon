/**
 * GET /mock-draft/[code]/results/image?seat={n}, and with &size=story the tall one
 *
 * The draft card of one team, for the people in the room (design spec 2, part A5). It
 * is the same card as the public one, but it needs no sharing: it has the access rule
 * of the results page, so only a signed in member who may open the room can draw it.
 * Only that member's own browser may keep it, for a minute, so that one Copy image
 * press does not draw it twice. It never holds the room's name or a member's name.
 *
 * A read that failed answers 503, so the Copy image button says the picture was not
 * copied in place of giving a wrong one. Every other refusal is the same 404.
 */

import { readerAccess } from "@/lib/account-tracking/reader-access";
import { buildDraftCard } from "@/lib/mock-draft/draft-card";
import { isRoomCode } from "@/lib/mock-draft/server/access";
import { drawDraftCard } from "@/lib/mock-draft/server/draw-card";
import { loadResultPlayers } from "@/lib/mock-draft/server/load-players";
import { readRoomResults } from "@/lib/mock-draft/server/read-results";
import { cardPlayers } from "@/lib/mock-draft/server/share-card";
import { requireMockDraftSettings } from "@/lib/mock-draft/settings-store";
import { redirectToCanonical, refuseOverPictureLimit, wholeSegment } from "@/lib/og/picture-request";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CACHE = "private, max-age=60";

function plain(status: number): Response {
  return new Response(status === 503 ? "Try again" : "Not found", {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

export async function GET(request: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const query = new URL(request.url).searchParams;
  const seatNo = wholeSegment(query.get("seat") ?? "", 16);
  if (!isRoomCode(code) || seatNo === null) return plain(404);
  const story = query.get("size") === "story";
  const elsewhere = redirectToCanonical(request, `?seat=${seatNo}${story ? "&size=story" : ""}`);
  if (elsewhere) return elsewhere;

  const settings = await requireMockDraftSettings().catch(() => null);
  if (!settings) return plain(503);
  if (!settings.feature.enabled) return plain(404);
  const reader = await readerAccess();
  if (reader.state === "guest" || reader.state === "suspended") return plain(404);
  const refused = await refuseOverPictureLimit(request);
  if (refused) return refused;

  const result = await readRoomResults({ userId: reader.userId, settings }, code);
  if (!result.ok) return plain(result.code === "failed" ? 503 : 404);
  const data = result.data;
  if (!data.finished) return plain(404);
  const seat = data.seats.find((s) => s.seat === seatNo);
  if (!seat) return plain(404);
  if (data.gradesFailed || data.valueSourceName === null || data.finishedAt === null) return plain(503);

  const players = await loadResultPlayers(data.picks.filter((pick) => pick.seat === seatNo));
  const card = buildDraftCard({
    name: seat.teamName ?? `Team ${seatNo}`,
    seat: seatNo,
    teams: data.settings.teams,
    rounds: data.settings.rounds,
    lineup: data.settings.lineup,
    formatName: data.formatName,
    valueSourceName: data.valueSourceName,
    finishedAt: data.finishedAt,
    picks: data.picks,
    grades: data.grades,
    lineups: data.lineups,
    awards: data.awards,
    steals: data.steals,
    players: cardPlayers(players),
  });
  return drawDraftCard(card, story ? "story" : "wide", CACHE);
}
