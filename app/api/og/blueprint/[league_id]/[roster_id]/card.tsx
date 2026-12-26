/**
 * Team Blueprint share images (plan section 11): shared loading and the two
 * renderers. Both routes READ ONLY: one leagues row, one rosters row and one
 * league_blueprint_cache row. No engine, no derived sync, no Sleeper call. A
 * page and its picture show the same numbers because both draw the stored
 * view.
 *
 * Both pictures are the page's report card in picture form: an FF Beacon
 * brand band first (most of the site is free, and a shared picture is where it gets
 * seen), then a letterhead with the team and the grade box, then ruled
 * two-column sections with the label in a margin column and the content in
 * the body column, so every figure sits on the same two vertical lines.
 *
 * Brand: FF Beacon night palette, Big Shoulders for the team name and grade,
 * Martian Mono for figures; no DPC colors or wording. Flat fills and rules in
 * place of boxes, no radius, no gradient. The overall grade is the one lamp
 * highlight; bars and rings are ink or violet.
 */

import { ImageResponse } from "next/og";
import { createAdminClient } from "@/lib/supabase/server";
import { formatEastern, formatEasternLongDate } from "@/lib/datetime";
import { ordinal } from "@/lib/league-team-status";
import { resolveLeagueContext } from "@/lib/league-format-resolution";
import { FFBEACON_SOURCE_SLUG } from "@/lib/signal-check/format";
import { readCachedBlueprint } from "@/lib/league-blueprint/cache";
import { gradesDraftCapital } from "@/lib/league-blueprint/grades";
import { loadBlueprintCtaFigure } from "@/lib/league-blueprint/cta-data";
import { fullPictureCache, GRADE_ONLY_CACHE, loadGamePlanPaywall } from "@/lib/membership/game-plan-gate";
import { readFeatureAccessForUser } from "@/lib/membership/access";
import { loadOwnTeamForUser, ownsRoster } from "@/lib/membership/own-team";
import { signedPictureCache, verifySharePictureToken } from "@/lib/membership/share-picture-token";
import { loadLeagueBlueprintSettings } from "@/lib/league-blueprint/settings";
import { buildBlueprintShareCard, describeBlueprint, type BlueprintShareCard } from "@/lib/league-blueprint/share";
import { encodePictureDescription, PICTURE_DESCRIPTION_HEADER } from "@/lib/picture-description";
import { SHARE_GAP, SHARE_WIDTH, shareLayout } from "@/lib/league-blueprint/share-layout";
import { ringRowSvg, ringRowWidth } from "@/lib/league-blueprint/ring-geometry";
import { gaugeGeometry, gaugeSvg } from "@/lib/league-blueprint/gauge-geometry";
import { loadRemoteImages, OG_FONTS, sleeperPlayerImageUrl } from "@/lib/og/assets";
import { fitText, OG_COLORS as C, OG_COLORS, OG_DISPLAY_STYLE, OG_MONO_STYLE, OG_POSITION_COLORS, OG_ROOT_STYLE, OgAccentBar, OgBrandMark, ogResponseOptions } from "@/lib/og/brand";
import { clip } from "@/lib/og/display-name";
import { renderHeadlineCard } from "@/lib/og/headline-card";
import { svgToDataUri } from "@/app/api/og/war/[league_id]/card";
import type { SleeperLeague } from "@/lib/sleeper";

export const MISSING_ROW_CACHE = "public, max-age=60, s-maxage=300";
export const MISSING_LEAGUE_CACHE = "public, max-age=0, s-maxage=60";
/** A signed link whose checks could not be read: the next request asks again. */
const UNCHECKED_CACHE = "private, no-store";

/** The tools the brand band advertises, in the site's own display order. */
export const SHARE_TOOLS = ["League Pulse", "Trade Calculator", "Rankings Builder", "Manager Pulse", "On The Clock", "Start / Sit"];
export const SHARE_TAGLINE = "Free fantasy football tools for Sleeper leagues";

const LINE_ACCENT = OG_COLORS.ink;
/** The "sells" segment of the activity split: muted, so lamp stays the one highlight. */
const WARNING = OG_COLORS.muted;

/** The admin's Low and High cut points for the trade activity gauge. */
export type GaugeBands = [number, number];

export type BlueprintImageLoad =
  | { kind: "response"; response: Response }
  /** `description` is what this picture shows, in words (lib/picture-description.ts). */
  | { kind: "card"; card: BlueprintShareCard; bands: GaugeBands; cache: string; description: string };

/** What each grade code is called on the picture; "Bench" and "Draft capital" are spelled out. */
const GRADE_NAME: Record<string, string> = { BN: "Bench", DC: "Draft capital" };

function withStatus(img: ImageResponse, status: number): Response {
  return new Response(img.body, { status, headers: img.headers });
}

/** Names what the picture shows, for the Copy image button to read out. */
export function described(img: Response, description: string): Response {
  img.headers.set(PICTURE_DESCRIPTION_HEADER, encodePictureDescription(description));
  return img;
}

/**
 * Validate, canonicalize and read. Everything the two routes share. With
 * `signedLinks` a good ?t= token (lib/membership/share-picture-token.ts) opens
 * the full picture while the Game Plan is premium; any other token is dropped by
 * the redirect to the plain address. A good token says who the link was made for,
 * not that they are still a member: that is asked again on every request.
 */
export async function loadBlueprintImage(
  request: Request,
  leagueId: string,
  rosterIdRaw: string,
  { signedLinks = false }: { signedLinks?: boolean } = {},
): Promise<BlueprintImageLoad> {
  if (!/^\d{1,20}$/.test(leagueId) || !/^\d{1,3}$/.test(rosterIdRaw)) {
    return { kind: "response", response: new Response("Invalid league or roster id", { status: 400 }) };
  }
  const url = new URL(request.url);
  const source = url.searchParams.get("source");
  const validSource = source && /^[a-z0-9-]{1,40}$/.test(source) ? source : null;
  const token = signedLinks ? url.searchParams.get("t") : null;
  const signed = verifySharePictureToken(token, { sleeperLeagueId: leagueId, rosterId: Number(rosterIdRaw) });
  const canonical = signed ? `?t=${token}` : validSource ? `?source=${validSource}` : "";
  if (url.search !== canonical) {
    return {
      kind: "response",
      response: Response.redirect(new URL(`${url.pathname}${canonical}`, url), 308),
    };
  }

  const admin = createAdminClient();
  const { data: league } = await admin
    .from("leagues")
    .select("id, name, season, status, metadata")
    .eq("sleeper_league_id", leagueId)
    .maybeSingle();
  if (!league) {
    const img = renderHeadlineCard(
      {
        eyebrow: "Game Plan",
        headlineTop: "League",
        headlineBottom: "not found",
        subhead: "Open the league in League Pulse to build its Game Plans.",
        footerLeft: "ffbeacon.com/tools/league-pulse",
        badge: "Game Plan",
      },
      MISSING_LEAGUE_CACHE,
    );
    return { kind: "response", response: withStatus(img, 404) };
  }

  const rosterId = Number(rosterIdRaw);
  // Owner rule 2026-12-21: the Blueprint is a decision tool and always prices
  // on FF Beacon values; ?source= is accepted (and kept canonical) but not used.
  const context = await resolveLeagueContext(admin, league.metadata as unknown as SleeperLeague, FFBEACON_SOURCE_SLUG);
  const season = String(league.season ?? new Date().getUTCFullYear());
  // Beacon Plus. A picture has no reader, so once the Game Plan is premium it
  // carries the overall grade and nothing else, unless the address is one a
  // member was given for their own team and still has the right to. The full
  // stored view is not even read.
  const paywall = await loadGamePlanPaywall();
  const link = paywall.premium && signed ? await checkLink(signed.userId, league.id, rosterId) : "stopped";
  if (paywall.premium && link !== "good") {
    const figure =
      context.coverage === "none"
        ? null
        : await loadBlueprintCtaFigure(admin, league.id, rosterId, season, context.sourceSlug);
    const teamName = await rosterTeamName(admin, league.id, rosterId);
    const img = renderHeadlineCard(
      {
        eyebrow: "Game Plan",
        headlineTop: clip(teamName, 30),
        headlineBottom: figure ? `Grade ${figure.overall.toFixed(1)} of 10` : "Game Plan",
        subhead: `${figure ? `Graded ${formatEasternLongDate(figure.generatedAt)}. ` : ""}The overall grade is free with an account. The full Game Plan is part of Beacon Plus.`,
        footerLeft: "ffbeacon.com/tools/league-pulse",
        badge: "Game Plan",
      },
      // A stopped link can start again, so its answer is kept as briefly.
      link === "unread"
        ? UNCHECKED_CACHE
        : signed
          ? signedPictureCache(new Date(), signed.expiresAt)
          : figure
            ? GRADE_ONLY_CACHE
            : MISSING_ROW_CACHE,
    );
    const shows = figure
      ? `${teamName}: only the overall grade, ${figure.overall.toFixed(1)} of 10, as of ${formatEasternLongDate(figure.generatedAt)}.`
      : `${teamName}: no grade.`;
    return {
      kind: "response",
      response: described(img, `${shows} The full Game Plan picture was not available.`),
    };
  }
  const cached =
    context.coverage === "none"
      ? null
      : await readCachedBlueprint(admin, { leagueRowId: league.id, rosterId, season, source: context.sourceSlug });
  if (!cached) {
    const teamName = await rosterTeamName(admin, league.id, rosterId);
    const img = renderHeadlineCard(
      {
        eyebrow: "Game Plan",
        headlineTop: clip(teamName, 30),
        headlineBottom: "Game Plan",
        subhead: "Open the Game Plan page to build it, then share.",
        footerLeft: "ffbeacon.com/tools/league-pulse",
        badge: "Game Plan",
      },
      MISSING_ROW_CACHE,
    );
    return {
      kind: "response",
      response: described(img, `${teamName}: no Game Plan is on the picture, because none is stored yet.`),
    };
  }
  const settings = await loadLeagueBlueprintSettings(admin);
  // A plan stored before draft capital stopped being graded for its kind of
  // league still carries an empty section until the page is opened again.
  const view = gradesDraftCapital(cached.view.header.leagueKind)
    ? cached.view
    : { ...cached.view, capital: null };
  return {
    kind: "card",
    card: buildBlueprintShareCard(view, { leagueName: league.name }),
    bands: [settings.activity.lowBelow, settings.activity.highAbove],
    cache: signed
      ? signedPictureCache(new Date(), signed.expiresAt)
      : fullPictureCache(new Date(), paywall.startsAt),
    description: describeBlueprint(view),
  };
}

/**
 * Is the account a link was made for still entitled, and is this still its team?
 * "unread" is a failed read: it denies too, and must not be kept.
 */
async function checkLink(userId: string, leagueRowId: string, rosterId: number): Promise<"good" | "stopped" | "unread"> {
  const [entitled, team] = await Promise.all([
    readFeatureAccessForUser(userId, "game-plan"),
    loadOwnTeamForUser(userId, leagueRowId),
  ]);
  const teamUnread = team.status === "unknown" && team.reason === "failed";
  if (entitled === "no" || (!teamUnread && !ownsRoster(team, rosterId))) return "stopped";
  return entitled === "yes" && !teamUnread ? "good" : "unread";
}

async function rosterTeamName(
  admin: ReturnType<typeof createAdminClient>,
  leagueRowId: string,
  rosterId: number,
): Promise<string> {
  const { data: roster } = await admin
    .from("rosters")
    .select("owner_user_id")
    .eq("league_id", leagueRowId)
    .eq("sleeper_roster_id", rosterId)
    .maybeSingle();
  if (!roster?.owner_user_id) return "This team";
  const { data: user } = await admin
    .from("league_users")
    .select("team_name, display_name")
    .eq("league_id", leagueRowId)
    .eq("sleeper_user_id", roster.owner_user_id)
    .maybeSingle();
  return user?.team_name || user?.display_name || "This team";
}

// ---- shared pieces ---------------------------------------------------------

/** Both ends are the same violet, so the ring fill is flat. */
const RING_OPTS = { stroke: 7, trackColor: C.ink, fromColor: C.violetInk, toColor: C.violetInk };

function Pill({ text, size = 20 }: { text: string; size?: number }) {
  return (
    <div
      style={{
        display: "flex",
        padding: `${Math.round(size * 0.3)}px ${Math.round(size * 0.7)}px`,
        border: `1px solid ${C.ink}`,
        color: C.ink,
        fontSize: size,
        fontWeight: 500,
      }}
    >
      {text}
    </div>
  );
}

/** A small uppercase label, the kind a form prints beside a blank. */
function Label({ children, size = 15, color = C.muted }: { children: string; size?: number; color?: string }) {
  return (
    // Body face, not mono: the margin column is 154 px and the section heights are
    // fixed by share-layout, so a wider face would wrap "Recommended trade activity" again.
    <div style={{ display: "flex", fontSize: size, fontWeight: 900, color, letterSpacing: "0.14em", textTransform: "uppercase" }}>
      {children}
    </div>
  );
}

/**
 * The FF Beacon band across the top of both pictures: the mark and the
 * wordmark, the tagline, and the tools as pills, with a rule under it.
 */
function BrandBand({ width, height, pillSize, tools }: { width: number; height: number; pillSize: number; tools: string[] }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", width, height }}>
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", width }}>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <OgBrandMark size={pillSize >= 16 ? 42 : 36} />
          <div style={{ display: "flex", marginTop: 8, fontSize: pillSize + 2, color: C.muted }}>{SHARE_TAGLINE}</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end" }}>
          <Label size={pillSize - 3}>Free tools</Label>
          <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "flex-end", gap: 8, marginTop: 8, maxWidth: Math.round(width * 0.58) }}>
            {tools.map((t) => (
              <Pill key={t} text={t} size={pillSize} />
            ))}
          </div>
        </div>
      </div>
      <div style={{ display: "flex", width, height: 1, background: LINE_ACCENT }} />
    </div>
  );
}

/** A label, a leader line and a value, the way a printed form draws one. */
function LeaderRow({ label, value, width, size = 18 }: { label: string; value: string; width: number; size?: number }) {
  return (
    <div style={{ display: "flex", alignItems: "flex-end", width, height: Math.round(size * 1.7) }}>
      <Label size={Math.round(size * 0.72)}>{label}</Label>
      <div style={{ display: "flex", flex: 1, height: 1, marginLeft: 10, marginRight: 10, marginBottom: 5, borderBottom: `1px solid ${LINE_ACCENT}` }} />
      <div style={{ display: "flex", fontSize: size, fontWeight: 500, color: C.ink, whiteSpace: "nowrap" }}>{value}</div>
    </div>
  );
}

/** The overall grade in a grade box, the report card's mark. */
function GradeBox({ overall, width, numberSize }: { overall: number; width: number; numberSize: number }) {
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        width,
        padding: "20px 16px 20px 16px",
        borderTop: `6px solid ${LINE_ACCENT}`,
      }}
    >
      <Label size={15}>Overall grade</Label>
      {/* The one lamp highlight in the image: the overall grade. */}
      <div
        style={{
          ...OG_DISPLAY_STYLE,
          display: "flex",
          marginTop: 6,
          fontSize: numberSize,
          lineHeight: 1,
          paddingBottom: 6,
          color: OG_COLORS.lamp,
        }}
      >
        {overall.toFixed(1)}
      </div>
      <Label size={13}>of 10</Label>
    </div>
  );
}

function Rings({ card, size, gap }: { card: BlueprintShareCard; size: number; gap: number }) {
  const width = ringRowWidth(card.grades.length, size, gap);
  const svg = ringRowSvg(
    card.grades.map((g) => g.grade),
    { size, gap, ...RING_OPTS },
  );
  return (
    <div style={{ display: "flex", flexDirection: "column", width }}>
      <div style={{ display: "flex", position: "relative", width, height: size }}>
        {/* Satori renders plain img elements only (next/image cannot run
            inside an ImageResponse), and needs a width and height on each. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={svgToDataUri(svg)} width={width} height={size} style={{ width, height: size }} alt="" />
        {card.grades.map((g, i) => (
          <div
            key={g.code}
            style={{
              display: "flex",
              position: "absolute",
              left: i * (size + gap),
              top: 0,
              width: size,
              height: size,
              alignItems: "center",
              justifyContent: "center",
              flexDirection: "column",
              fontSize: g.grade === null ? Math.round(size * 0.19) : Math.round(size * 0.36),
              fontWeight: 900,
              lineHeight: 1.1,
              color: g.grade === null ? C.muted : C.ink,
            }}
          >
            {g.grade === null ? (
              <>
                <div style={{ display: "flex" }}>Not</div>
                <div style={{ display: "flex" }}>scored</div>
              </>
            ) : (
              String(g.grade)
            )}
          </div>
        ))}
      </div>
      <div style={{ display: "flex", marginTop: 8 }}>
        {card.grades.map((g, i) => (
          <div
            key={g.code}
            style={{
              display: "flex",
              width: size,
              marginLeft: i === 0 ? 0 : gap,
              flexDirection: "column",
              alignItems: "center",
              fontSize: size >= 60 ? 15 : 12,
              fontWeight: 900,
              color: C.muted,
              letterSpacing: "0.06em",
              whiteSpace: "nowrap",
            }}
          >
            {(GRADE_NAME[g.code] ?? g.code).split(" ").map((w) => (
              <div key={w} style={{ display: "flex" }}>{w}</div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * A thin bar filled to a fraction of its track, with an optional mark. The
 * track is a 1 px ink outline drawn absolutely, so it adds nothing to the
 * layout; the fill is a flat violet unless the caller passes another.
 */
function Bar({ fraction, width, height = 8, fill = OG_COLORS.violetInk, mark }: { fraction: number; width: number; height?: number; fill?: string; mark?: number }) {
  const f = Math.min(1, Math.max(0, fraction));
  return (
    <div style={{ display: "flex", position: "relative", width, height }}>
      <div style={{ display: "flex", position: "absolute", top: 0, left: 0, right: 0, bottom: 0, border: `1px solid ${OG_COLORS.ink}` }} />
      <div style={{ display: "flex", width: Math.round(width * f), height, background: fill }} />
      {mark !== undefined && (
        <div style={{ display: "flex", position: "absolute", left: Math.round(width * Math.min(1, Math.max(0, mark))) - 1, top: -3, width: 2, height: height + 6, background: OG_COLORS.ink }} />
      )}
    </div>
  );
}

/**
 * The slot column is 60px wide. SUPERFLEX is the one shared label that does not
 * fit, so the image prints the SF the page already uses on a phone.
 */
function shareSlotLabel(label: string): string {
  return label === "SUPERFLEX" ? "SF" : label;
}

function pct(v: number | null, none: string): string {
  return v === null ? none : `${v.toFixed(1)}%`;
}

function ordinalShort(n: number | null, of: number): string {
  return n === null ? "Unranked" : `${ordinal(n)} of ${of}`;
}

function priorityText(p: string): string {
  return clip(p, 140);
}

function strategyText(s: BlueprintShareCard["strategy"][number]): string {
  return s.empty ? clip(s.empty, 110) : clip(`${s.out} for ${s.in}${s.verdict ? `. ${s.verdict}` : ""}`, 120);
}

function metaLine(card: BlueprintShareCard, max: number): string {
  return clip(
    [card.ownerHandle ? `@${card.ownerHandle}` : null, card.record, card.leagueName]
      .filter(Boolean)
      .join("  /  "),
    max,
  );
}

// ---- 1200 x 630 link preview -----------------------------------------------

/** 1200 x 630 link preview (plan 11.2). */
export function renderPreview(card: BlueprintShareCard, cacheControl: string): ImageResponse {
  const W = 1200 - 80;
  const leftW = 700;
  const name = fitText(card.teamName, { width: leftW, maxSize: 58, minSize: 34, maxLines: 2 });
  const first = fitText(card.priorities[0] ?? "", { width: leftW, maxSize: 24, minSize: 20, maxLines: 2, weight: 500 });
  const rest = card.priorities.slice(1, 3).map((p) => fitText(p, { width: leftW - 36, maxSize: 19, minSize: 19, maxLines: 2, weight: 500 }));
  return new ImageResponse(
    (
      <div style={{ ...OG_ROOT_STYLE, padding: "30px 40px 0 40px" }}>
        <OgAccentBar />
        <BrandBand width={W} height={92} pillSize={15} tools={SHARE_TOOLS.slice(0, 5)} />

        <div style={{ display: "flex", flex: 1, paddingTop: 26 }}>
          <div style={{ display: "flex", flexDirection: "column", width: leftW }}>
            <Label size={17}>Game Plan</Label>
            <div style={{ ...OG_DISPLAY_STYLE, display: "flex", marginTop: 10, fontSize: name.fontSize, lineHeight: 1.05 }}>
              {name.text}
            </div>
            <div style={{ display: "flex", marginTop: 10, fontSize: 19, color: C.muted }}>{metaLine(card, 70)}</div>
            <div style={{ display: "flex", gap: 24, marginTop: 14 }}>
              <LeaderRow label="Standing" value={clip(card.statusLabel ?? "Not computed yet", 22)} width={(leftW - 24) / 2} size={17} />
              <LeaderRow label="Format" value={clip(card.formatDisplay, 24)} width={(leftW - 24) / 2} size={17} />
            </div>
            <div style={{ display: "flex", gap: 24 }}>
              <LeaderRow label="Roster" value={clip(card.rosterArchetype, 22)} width={(leftW - 24) / 2} size={17} />
              <LeaderRow label="Values" value={clip(card.sourceDisplay, 24)} width={(leftW - 24) / 2} size={17} />
            </div>
            {first.text && (
              <div style={{ display: "flex", marginTop: 22, alignItems: "flex-start", gap: 12 }}>
                <div style={{ ...OG_MONO_STYLE, display: "flex", fontSize: 24, color: C.ink }}>1</div>
                <div style={{ display: "flex", flex: 1, fontSize: first.fontSize, fontWeight: 500, color: C.ink, lineHeight: 1.3 }}>
                  {first.text}
                </div>
              </div>
            )}
            {rest.map((r, i) => (
              <div key={i} style={{ display: "flex", marginTop: 10, alignItems: "flex-start", gap: 12 }}>
                <div style={{ ...OG_MONO_STYLE, display: "flex", width: 24, fontSize: 19, color: C.muted }}>{String(i + 2)}</div>
                <div style={{ display: "flex", flex: 1, fontSize: 19, fontWeight: 500, color: C.muted, lineHeight: 1.3 }}>{r.text}</div>
              </div>
            ))}
          </div>
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", marginLeft: "auto", width: 380 }}>
            <GradeBox overall={card.overall} width={250} numberSize={120} />
            <div style={{ display: "flex", marginTop: 18 }}>
              <Rings card={card} size={48} gap={10} />
            </div>
          </div>
        </div>

        <div style={{ display: "flex", height: 58, alignItems: "center", justifyContent: "space-between", borderTop: `1px solid ${C.ink}` }}>
          <div style={{ display: "flex", fontSize: 17, color: C.muted }}>
            {clip(`Prepared ${formatEastern(card.generatedAt)}. ${card.formatDisplay} values by ${card.sourceDisplay}.`, 90)}
          </div>
          <div style={{ display: "flex", fontSize: 17, fontWeight: 900, color: C.muted }}>ffbeacon.com/tools/league-pulse</div>
        </div>
      </div>
    ),
    ogResponseOptions(cacheControl),
  );
}

// ---- portrait share card ----------------------------------------------------

const PAD = 48;
const LABEL_W = 170;

/** One ruled section: the label in the margin column, the content beside it. */
function Section({ label, height, width, children }: { label: string; height: number; width: number; children: React.ReactNode }) {
  return (
    <div style={{ display: "flex", width, height, borderTop: `3px solid ${C.ink}`, paddingTop: 20 }}>
      <div style={{ display: "flex", width: LABEL_W, flexShrink: 0, paddingRight: 16 }}>
        <Label size={15}>{label}</Label>
      </div>
      <div style={{ display: "flex", flexDirection: "column", flex: 1, minWidth: 0 }}>{children}</div>
    </div>
  );
}

/** Portrait share card, 1080 wide, as tall as its sections (plan 11.3). */
export async function renderPortrait(card: BlueprintShareCard, bands: GaugeBands | undefined, cacheControl: string): Promise<ImageResponse> {
  const W = SHARE_WIDTH - PAD * 2;
  const CW = W - LABEL_W;
  const layout = shareLayout({
    slots: card.lineup.length,
    capitalSeasons: card.capital ? card.capital.length : null,
    // Sized from the text so three short priorities do not leave a blank band.
    priorityLines: card.priorities.map((p, i) => {
      const size = i === 0 ? 30 : 24;
      return fitText(priorityText(p), { width: CW - 44, maxSize: size, minSize: size, maxLines: 6, weight: i === 0 ? 900 : 500 }).lines;
    }),
    strategyLines: card.strategy.map((s) => fitText(strategyText(s), { width: CW, maxSize: 20, minSize: 20, maxLines: 4, weight: 500 }).lines),
  });
  const photos = await loadRemoteImages(card.lineup.slice(0, 12).map((r) => sleeperPlayerImageUrl(r.sleeperId, r.position)));
  const nameW = W - 280;
  const name = fitText(card.teamName, { width: nameW, maxSize: 54, minSize: 34, maxLines: 2 });
  const gaugeW = 260;
  const gaugeGeo = gaugeGeometry(card.activity.score, { width: gaugeW, stroke: 20, bands });
  const gauge = gaugeSvg(card.activity.score, {
    width: gaugeW,
    stroke: 20,
    bands,
    trackColor: C.ink,
    fromColor: C.violetInk,
    toColor: C.violetInk,
    tickColor: C.muted,
  });
  const h = Object.fromEntries(layout.sections.map((s) => [s.key, s.height]));
  const topStarter = card.lineup.reduce((m, r) => Math.max(m, r.value ?? 0), 0);
  const even = 100 / Math.max(card.teamCount, 1);
  const shareScale = Math.max(even * 3, card.valueShare.pct ?? 0, card.productionShare.pct ?? 0);
  const moverScale = [...card.risers, ...card.fallers].reduce((m, x) => Math.max(m, Math.abs(x.pct)), 0);
  const topSeason = card.capital ? card.capital.reduce((m, s) => Math.max(m, s.value), 0) : 0;
  const splitW = CW - gaugeW - 40;
  // Draft capital is drawn for dynasty leagues only; elsewhere the
  // section is left out and the card is that much shorter.
  const cardHeight = layout.height - (card.capital !== null ? 0 : h.capital + SHARE_GAP);
  // Every pick held is unpriced: the page's rule (capital-panel.tsx), not a zero total.
  const capitalUnpriced =
    card.capital !== null &&
    card.capital.some((s) => s.pickCount > 0) &&
    card.capital.every((s) => s.unpricedCount >= s.pickCount);

  return new ImageResponse(
    (
      <div style={{ ...OG_ROOT_STYLE, padding: `${PAD}px ${PAD}px 0 ${PAD}px`, gap: SHARE_GAP }}>
        <OgAccentBar />
        <BrandBand width={W} height={h.brand} pillSize={16} tools={SHARE_TOOLS} />

        {/* Letterhead: the team at left, the grade box at right. */}
        <div style={{ display: "flex", width: W, height: h.letterhead, justifyContent: "space-between" }}>
          <div style={{ display: "flex", flexDirection: "column", width: nameW }}>
            <Label size={17}>Game Plan</Label>
            <div style={{ ...OG_DISPLAY_STYLE, display: "flex", fontSize: name.fontSize, lineHeight: 1.05, marginTop: 10 }}>{name.text}</div>
            <div style={{ display: "flex", fontSize: 20, color: C.muted, marginTop: 10 }}>{metaLine(card, 64)}</div>
            <div style={{ display: "flex", gap: 24, marginTop: 14 }}>
              <LeaderRow label="Standing" value={clip(card.statusLabel ?? "Not computed yet", 22)} width={(nameW - 24) / 2} />
              <LeaderRow label="Format" value={clip(card.formatDisplay, 26)} width={(nameW - 24) / 2} />
            </div>
            <div style={{ display: "flex", gap: 24 }}>
              <LeaderRow label="Roster" value={clip(card.rosterArchetype, 22)} width={(nameW - 24) / 2} />
              <LeaderRow label="Values" value={clip(card.sourceDisplay, 26)} width={(nameW - 24) / 2} />
            </div>
          </div>
          <GradeBox overall={card.overall} width={240} numberSize={116} />
        </div>

        <Section label="Grades" height={h.grades} width={W}>
          <div style={{ display: "flex", alignItems: "flex-start", gap: 36 }}>
            <Rings card={card} size={64} gap={14} />
            <div style={{ display: "flex", flexDirection: "column", gap: 6, paddingTop: 4 }}>
              <div style={{ display: "flex", fontSize: 18, color: C.muted }}>{clip(`Team direction: ${card.valueArchetype ?? "not computed yet"}`, 32)}</div>
              <div style={{ display: "flex", fontSize: 18, color: C.muted }}>{clip(`Outlook: ${card.outlook ?? "one season"}`, 32)}</div>
              <div style={{ display: "flex", fontSize: 16, color: C.muted }}>{`10 is the best of ${card.teamCount} teams`}</div>
            </div>
          </div>
        </Section>

        <Section label="Starting lineup" height={h.lineup} width={W}>
          <div style={{ display: "flex", flexDirection: "column" }}>
            {card.lineup.map((r, i) => (
              <div key={i} style={{ display: "flex", alignItems: "center", height: 52, gap: 14, borderBottom: i === card.lineup.length - 1 ? "none" : `1px solid ${OG_COLORS.ink}` }}>
                <div style={{ display: "flex", width: 60, fontSize: 20, color: C.muted, fontWeight: 900 }}>{clip(shareSlotLabel(r.slotLabel), 5)}</div>
                {photos[i] ? (
                  // Satori renders plain img elements only; next/image cannot run here.
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={photos[i]!} width={38} height={38} style={{ width: 38, height: 38 }} alt="" />
                ) : (
                  <div
                    style={{
                      display: "flex",
                      width: 38,
                      height: 38,
                      background: C.ink,
                      alignItems: "center",
                      justifyContent: "center",
                      fontSize: 13,
                      fontWeight: 900,
                      color: OG_POSITION_COLORS[r.position ?? ""] ?? C.muted,
                    }}
                  >
                    {r.position ?? ""}
                  </div>
                )}
                <div style={{ display: "flex", flex: 1, fontSize: 24, fontWeight: 500 }}>{r.name ? clip(r.name, 24) : "Empty"}</div>
                <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", width: 130 }}>
                  <div style={{ ...(r.value === null ? { fontWeight: 900 } : OG_MONO_STYLE), display: "flex", fontSize: r.value === null ? 15 : 22, whiteSpace: "nowrap" }}>
                    {r.value === null ? (r.name ? "No market value" : "") : r.value.toLocaleString("en-US")}
                  </div>
                  {r.value !== null && <Bar fraction={topStarter > 0 ? r.value / topStarter : 0} width={110} height={4} />}
                </div>
                <div style={{ display: "flex", width: 76, justifyContent: "flex-end", fontSize: 18, color: C.muted }}>
                  {r.positionRank !== null && r.position ? `${r.position}${r.positionRank}` : ""}
                </div>
                <div style={{ display: "flex", width: 150, justifyContent: "flex-end" }}>
                  {r.call && <Pill text={r.call} size={16} />}
                </div>
              </div>
            ))}
          </div>
        </Section>

        <Section label="Share of league" height={h.shares} width={W}>
          <div style={{ display: "flex", gap: 40 }}>
            {(
              [
                ["Value share", card.valueShare, "No market value"],
                ["Production share", card.productionShare, "No projection"],
              ] as const
            ).map(([label, f, none]) => (
              <div key={label} style={{ display: "flex", flexDirection: "column", width: (CW - 40) / 2 }}>
                <Label size={14}>{label}</Label>
                <div style={{ ...(f.pct === null ? { fontWeight: 900 } : OG_MONO_STYLE), display: "flex", fontSize: f.pct === null ? 30 : 50, lineHeight: f.pct === null ? 1.7 : 1.05 }}>{pct(f.pct, none)}</div>
                <div style={{ display: "flex", fontSize: 17, color: C.muted, marginBottom: 10 }}>{ordinalShort(f.rank, card.teamCount)}</div>
                {f.pct !== null && <Bar fraction={f.pct / shareScale} width={(CW - 40) / 2} height={10} mark={even / shareScale} />}
              </div>
            ))}
          </div>
          <div style={{ display: "flex", fontSize: 15, color: C.muted, marginTop: 10 }}>{`The mark on each bar is an even ${even.toFixed(1)}% share.`}</div>
        </Section>

        <Section label="Recommended trade activity" height={h.calls} width={W}>
          <div style={{ display: "flex", gap: 40 }}>
            <div style={{ display: "flex", flexDirection: "column", width: gaugeW }}>
              {/* Satori renders plain img elements only; next/image cannot run here. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={svgToDataUri(gauge)} width={gaugeW} height={gaugeGeo.height} style={{ width: gaugeW, height: gaugeGeo.height }} alt="" />
              <div style={{ ...OG_DISPLAY_STYLE, display: "flex", fontSize: 40, color: C.ink, paddingBottom: 4 }}>
                {card.activity.band}
              </div>
              <div style={{ display: "flex", fontSize: 16, color: C.muted }}>{`${card.activity.score} of 100`}</div>
              <div style={{ display: "flex", fontSize: 14, color: C.muted, marginTop: 4 }}>
                {`Low under ${(bands ?? [34, 66])[0]}, High over ${(bands ?? [34, 66])[1]}`}
              </div>
            </div>
            <div style={{ display: "flex", flexDirection: "column", width: splitW }}>
              <div style={{ display: "flex", width: splitW, height: 14, overflow: "hidden", gap: 2 }}>
                <div style={{ display: "flex", width: Math.round((splitW * card.activity.sellsPct) / 100), height: 14, background: WARNING }} />
                <div style={{ display: "flex", width: Math.round((splitW * card.activity.cutsPct) / 100), height: 14, background: OG_COLORS.flareInk }} />
                <div style={{ display: "flex", width: Math.round((splitW * card.activity.buildsPct) / 100), height: 14, background: C.violetInk }} />
                <div style={{ display: "flex", width: Math.round((splitW * card.activity.holdsPct) / 100), height: 14, background: OG_COLORS.ink }} />
              </div>
              <div style={{ display: "flex", gap: 22, marginTop: 12 }}>
                {(
                  [
                    ["Sells", card.activity.sellsPct, WARNING],
                    ["Cuts", card.activity.cutsPct, OG_COLORS.flareInk],
                    ["Builds", card.activity.buildsPct, C.violetInk],
                    ["Holds", card.activity.holdsPct, OG_COLORS.ink],
                  ] as const
                ).map(([l, v, color]) => (
                  <div key={l} style={{ display: "flex", flexDirection: "column" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                      <div style={{ display: "flex", width: 10, height: 10, background: color }} />
                      <Label size={13}>{l}</Label>
                    </div>
                    <div style={{ ...OG_MONO_STYLE, display: "flex", fontSize: 28 }}>{`${v}%`}</div>
                  </div>
                ))}
              </div>
              <div style={{ display: "flex", gap: 28, marginTop: 14 }}>
                {(
                  [
                    ["Top sells", card.sells],
                    ["Buy targets", card.buys],
                  ] as const
                ).map(([l, list]) => (
                  <div key={l} style={{ display: "flex", flexDirection: "column", flex: 1 }}>
                    <Label size={13}>{l}</Label>
                    {list.length === 0 ? (
                      <div style={{ display: "flex", fontSize: 18, color: C.muted, marginTop: 4 }}>None</div>
                    ) : (
                      list.map((x) => (
                        <div key={x.name} style={{ display: "flex", fontSize: 18, gap: 8, marginTop: 4 }}>
                          <div style={{ display: "flex", width: 34, color: OG_POSITION_COLORS[x.position] ?? C.muted, fontWeight: 900 }}>{x.position}</div>
                          <div style={{ display: "flex" }}>{clip(x.name, 20)}</div>
                        </div>
                      ))
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </Section>

        <Section label={`Movers, ${card.moversWindow}`} height={h.movers} width={W}>
          <div style={{ display: "flex", gap: 40 }}>
            {(
              [
                ["Rising", card.risers, OG_COLORS.violetInk],
                ["Falling", card.fallers, OG_COLORS.flareInk],
              ] as const
            ).map(([l, list, color]) => (
              <div key={l} style={{ display: "flex", flexDirection: "column", width: (CW - 40) / 2 }}>
                <Label size={13}>{l}</Label>
                {list.length === 0 ? (
                  <div style={{ display: "flex", fontSize: 18, color: C.muted, marginTop: 6 }}>No player moved enough to list.</div>
                ) : (
                  list.map((m) => (
                    <div key={m.name} style={{ display: "flex", flexDirection: "column", marginTop: 8 }}>
                      <div style={{ display: "flex", fontSize: 19, justifyContent: "space-between" }}>
                        <div style={{ display: "flex" }}>{clip(m.name, 22)}</div>
                        <div style={{ display: "flex", fontWeight: 900 }}>{`${m.pct > 0 ? "+" : ""}${m.pct.toFixed(1)}%`}</div>
                      </div>
                      <div style={{ display: "flex", marginTop: 4 }}>
                        <Bar fraction={moverScale > 0 ? Math.abs(m.pct) / moverScale : 0} width={(CW - 40) / 2} height={5} fill={color} />
                      </div>
                    </div>
                  ))
                )}
              </div>
            ))}
          </div>
        </Section>

        {card.capital !== null && (
        <Section label="Draft capital" height={h.capital} width={W}>
          {card.capital.length === 0 ? (
            <div style={{ display: "flex", fontSize: 20, color: C.muted }}>This roster holds no future picks.</div>
          ) : capitalUnpriced ? (
            <div style={{ display: "flex", fontSize: 20, color: C.muted }}>No pick values</div>
          ) : (
            card.capital.map((s) => (
              <div key={s.season} style={{ display: "flex", height: 44, alignItems: "center", gap: 20 }}>
                <div style={{ display: "flex", width: 70, fontSize: 22, fontWeight: 900 }}>{String(s.season)}</div>
                <div style={{ display: "flex", flex: 1 }}>
                  <Bar fraction={topSeason > 0 ? s.value / topSeason : 0} width={CW - 70 - 150 - 150 - 60} height={10} />
                </div>
                <div style={{ display: "flex", width: 150, justifyContent: "flex-end", fontSize: 22, fontWeight: 900 }}>{s.value.toLocaleString("en-US")}</div>
                <div style={{ display: "flex", width: 150, justifyContent: "flex-end", fontSize: 17, color: C.muted }}>{ordinalShort(s.rank, card.teamCount)}</div>
              </div>
            ))
          )}
        </Section>
        )}

        <Section label="The plan" height={h.priorities} width={W}>
          {card.priorities.map((p, i) => (
            <div key={i} style={{ display: "flex", gap: 14, marginBottom: 10, alignItems: "flex-start" }}>
              <div
                style={{
                  display: "flex",
                  width: 30,
                  fontSize: i === 0 ? 30 : 24,
                  fontWeight: 900,
                  color: i < 3 ? C.ink : C.muted,
                }}
              >
                {String(i + 1)}
              </div>
              <div style={{ display: "flex", flex: 1, fontSize: i === 0 ? 30 : 24, lineHeight: 1.27, fontWeight: i === 0 ? 900 : 500, color: i === 0 ? C.ink : C.muted }}>
                {priorityText(p)}
              </div>
            </div>
          ))}
        </Section>

        <Section label="Trade shapes" height={h.strategy} width={W}>
          {card.strategy.map((s) => (
            <div key={s.label} style={{ display: "flex", flexDirection: "column", marginBottom: 12 }}>
              <div style={{ display: "flex", fontSize: 22, fontWeight: 900 }}>{s.label}</div>
              <div style={{ display: "flex", fontSize: 20, lineHeight: 1.25, color: C.muted }}>{strategyText(s)}</div>
            </div>
          ))}
        </Section>

        <Section label="Partners" height={h.partners} width={W}>
          <div style={{ display: "flex", fontSize: 22, lineHeight: 1.3 }}>
            {card.partnersClosed
              ? "No suggested deals."
              : card.partners.length === 0
              ? "Not enough priced rosters to name a partner."
              : clip(card.partners.map((p) => (p.handle && !p.teamName.includes(`@${p.handle}`) ? `${p.teamName} (@${p.handle})` : p.teamName)).join(", "), 80)}
          </div>
        </Section>

        <div style={{ display: "flex", width: W, height: h.footer, alignItems: "center", justifyContent: "space-between", borderTop: `1px solid ${LINE_ACCENT}` }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <OgBrandMark size={32} />
            <div style={{ display: "flex", fontSize: 16, color: C.muted }}>
              {clip(`Prepared ${formatEastern(card.generatedAt)}. ${card.formatDisplay} values by ${card.sourceDisplay}.`, 96)}
            </div>
            <div style={{ display: "flex", fontSize: 15, color: C.muted }}>
              {card.hasDefenders ? "Defenders carry no market value. Not a promise about any player." : "Not a promise about any player; the league's numbers as they stand."}
            </div>
          </div>
          <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end" }}>
            <Label size={13}>Build yours</Label>
            <div style={{ display: "flex", fontSize: 17, fontWeight: 900, color: C.muted, marginTop: 4 }}>ffbeacon.com/tools/league-pulse</div>
          </div>
        </div>
      </div>
    ),
    { width: layout.width, height: cardHeight, fonts: OG_FONTS, headers: { "Cache-Control": cacheControl } },
  );
}
