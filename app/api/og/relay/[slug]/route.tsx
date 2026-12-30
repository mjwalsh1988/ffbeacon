import { ImageResponse } from "next/og";
import { formatEastern } from "@/lib/datetime";
import { loadRelayBySlug } from "@/lib/relays/load";
import { findCurrentRelaySlug } from "@/lib/relays/previous-slugs";
import { RELAY_KIND_LABELS } from "@/lib/relays/types";
import { createAdminClient, createCachedReadClient } from "@/lib/supabase/server";
import { renderHeadlineCard } from "@/lib/og/headline-card";
import {
  fitText,
  OG_COLORS as C,
  OG_DISPLAY_STYLE,
  OG_MONO_STYLE,
  OG_ROOT_STYLE,
  OgAccentBar,
  OgBrandMark,
  ogResponseOptions,
} from "@/lib/og/brand";
import { redirectToCanonical, refuseOverPictureLimit } from "@/lib/og/picture-request";

export const runtime = "nodejs";

// Short on purpose: a Relay can be retracted, and a long stale window would
// keep its card circulating from the CDN for a day after the permalink stopped
// showing it.
const CACHE = "public, max-age=300, s-maxage=1800, stale-while-revalidate=1800";
const WIDTH = 1072;
const HEADLINE_LINE_HEIGHT = 1.12;

/**
 * GET /api/og/relay/[slug]
 *
 * The share card for one Relay, the short report that reads like a social
 * post. Every Relay permalink used to share the generic Brief card, so a link
 * to "Giants rule out Jaxson Dart" previewed as "The news that changes your
 * lineup" and said nothing about the news.
 *
 * Published Relays only, through the same public read path the permalink uses
 * (loadRelayBySlug filters on status), so a retracted or hidden Relay can
 * never be drawn. Anything else gets the generic Brief card.
 *
 * Every figure on it is the Relay's own: the headline, up to three of its
 * facts, who reported it and when, in Eastern time (CLAUDE.md, Time Display).
 */
export async function GET(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const elsewhere = redirectToCanonical(request, "");
  if (elsewhere) return elsewhere;
  const refused = await refuseOverPictureLimit(request);
  if (refused) return refused;
  if (!slug || slug.length > 120 || !/^[a-z0-9-]+$/.test(slug)) return briefCard();

  let relay: Awaited<ReturnType<typeof loadCardRelay>>;
  try {
    relay = await loadCardRelay(slug);
  } catch (error) {
    // A share preview has no error page. Never stored, so the next ask gets the real card.
    console.error("[relays] share card could not be read", error);
    return briefCard("no-store");
  }
  if (!relay) return briefCard();

  const headline = fitText(relay.headline, { width: WIDTH, maxSize: 58, minSize: 34, maxLines: 3 });
  const facts = relay.facts.slice(0, 3).map((f) => ({
    label: f.label,
    value: fitText(f.value, { width: Math.floor((WIDTH - 2 * 14) / 3) - 40, maxSize: 22, minSize: 17, maxLines: 2, weight: 500 }),
  }));
  const source = `Reported by @${relay.sourceHandle.replace(/^@/, "")}, ${formatEastern(relay.sourcePostedAt)}`;

  return new ImageResponse(
    (
      <div style={{ ...OG_ROOT_STYLE, padding: "52px 64px 40px 64px" }}>
        <OgAccentBar />
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexShrink: 0 }}>
          <OgBrandMark />
          <p
            style={{
              ...OG_MONO_STYLE,
              fontSize: 20,
              background: C.lamp,
              color: C.onLamp,
              margin: 0,
              padding: "4px 12px",
              letterSpacing: 4,
              textTransform: "uppercase",
            }}
          >
            {RELAY_KIND_LABELS[relay.kind] ?? "News"}
          </p>
        </div>

        <div style={{ display: "flex", flexDirection: "column", flex: 1, justifyContent: "center", minHeight: 0 }}>
          <p style={{ ...OG_MONO_STYLE, fontSize: 19, color: C.muted, margin: 0, letterSpacing: 4, textTransform: "uppercase" }}>
            The Beacon Brief
          </p>
          <p
            style={{
              ...OG_DISPLAY_STYLE,
              fontSize: headline.fontSize,
              lineHeight: HEADLINE_LINE_HEIGHT,
              margin: "14px 0 0 0",
              height: Math.ceil(headline.lines * headline.fontSize * HEADLINE_LINE_HEIGHT),
              flexShrink: 0,
            }}
          >
            {headline.text}
          </p>
          {facts.length > 0 && (
            <div style={{ display: "flex", gap: 14, marginTop: 26, flexShrink: 0 }}>
              {facts.map((f, i) => (
                <div
                  key={`${f.label}-${i}`}
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    flex: 1,
                    padding: "12px 0 0 0",
                    borderTop: `3px solid ${C.ink}`,
                  }}
                >
                  <p style={{ ...OG_MONO_STYLE, fontSize: 14, color: C.muted, margin: 0, letterSpacing: 1.5, textTransform: "uppercase" }}>
                    {fitText(f.label, { width: 280, maxSize: 14, minSize: 12, maxLines: 1 }).text}
                  </p>
                  <p style={{ fontSize: f.value.fontSize, color: C.ink, margin: "6px 0 0 0", lineHeight: 1.25 }}>{f.value.text}</p>
                </div>
              ))}
            </div>
          )}
        </div>

        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            borderTop: `1px solid ${C.ink}`,
            paddingTop: 16,
            flexShrink: 0,
          }}
        >
          <p style={{ fontSize: 19, color: C.muted, margin: 0 }}>{fitText(source, { width: 760, maxSize: 19, minSize: 15, maxLines: 1, weight: 500 }).text}</p>
          <p style={{ fontSize: 20, fontWeight: 900, color: C.muted, margin: 0 }}>ffbeacon.com/brief</p>
        </div>
      </div>
    ),
    ogResponseOptions(CACHE),
  );
}

/** The published Relay at this address, or the one that used to live there. */
async function loadCardRelay(slug: string) {
  const client = createCachedReadClient();
  const relay = await loadRelayBySlug(client, slug);
  if (relay) return relay;
  const current = await findCurrentRelaySlug(createAdminClient(), slug);
  return current ? loadRelayBySlug(client, current) : null;
}

/** A slug that names no published Relay: the Brief's own card. */
function briefCard(cache = CACHE): ImageResponse {
  return renderHeadlineCard(
    {
      eyebrow: "The Beacon Brief",
      headlineTop: "The news that",
      headlineBottom: "changes your lineup",
      subhead:
        "Injuries, snap counts, trades, and depth chart moves, written plainly and tied to the players you actually roster.",
      facts: ["Updated all day", "Free to read"],
      footerLeft: "ffbeacon.com/brief",
      badge: "The Beacon Brief",
    },
    cache,
  );
}
