/**
 * The headline card: the layout the fixed pages, the guides and the Discord
 * invite all share. A mono eyebrow, a two-line display headline (the second
 * line is the one lamp highlight), a subhead, up to three ruled tags and a footer.
 *
 * One template rather than three copies. The page, guide and join routes each
 * carried their own copy of this markup, and all three had drifted the same
 * way (a gradient square for a logo, system fonts, a short accent bar, and
 * descenders clipped off the gradient line).
 *
 * SERVER ONLY (imports ./brand, which reads the font and logo files).
 */

import { ImageResponse } from "next/og";
import {
  fitText,
  OG_COLORS as C,
  OG_DISPLAY_STYLE,
  OG_MONO_STYLE,
  OG_ROOT_STYLE,
  OgAccentBar,
  OgBrandMark,
  ogResponseOptions,
} from "./brand";

export interface HeadlineCard {
  /** Small uppercase line above the headline. Says what kind of thing this is. */
  eyebrow: string;
  /** First headline line, in plain ink. */
  headlineTop: string;
  /** Second headline line, in the lamp highlight. */
  headlineBottom: string;
  /** The sentence under it: what you get, in the words a reader would use. */
  subhead: string;
  /** Up to three short pills. Reasons to click, not features. */
  facts?: string[];
  /** Printed bottom-left, e.g. "ffbeacon.com/tools/faab". */
  footerLeft: string;
  /** Short label printed bottom-right. */
  badge: string;
}

/** Content width inside the 64px side padding. */
const WIDTH = 1072;

export const HEADLINE_CARD_CACHE = "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800";

export function renderHeadlineCard(card: HeadlineCard, cacheControl = HEADLINE_CARD_CACHE): ImageResponse {
  // Both headline lines share one size, so the pair reads as one headline:
  // the largest size at which BOTH fit on a single line each.
  const top = fitText(card.headlineTop, { width: WIDTH, maxSize: 68, minSize: 40, maxLines: 1 });
  const bottom = fitText(card.headlineBottom, { width: WIDTH, maxSize: 68, minSize: 40, maxLines: 1 });
  const size = Math.min(top.fontSize, bottom.fontSize);
  const subhead = fitText(card.subhead, { width: 1000, maxSize: 26, minSize: 20, maxLines: 2, weight: 500 });
  const facts = (card.facts ?? []).slice(0, 3);

  return new ImageResponse(
    (
      <div style={{ ...OG_ROOT_STYLE, padding: "52px 64px 40px 64px" }}>
        <OgAccentBar />
        <div style={{ display: "flex", flexShrink: 0 }}>
          <OgBrandMark />
        </div>

        <div style={{ display: "flex", flexDirection: "column", flex: 1, justifyContent: "center", minHeight: 0 }}>
          <p
            style={{
              ...OG_MONO_STYLE,
              fontSize: 19,
              color: C.muted,
              margin: 0,
              textTransform: "uppercase",
              letterSpacing: 4,
              display: "flex",
            }}
          >
            {card.eyebrow}
          </p>
          <p
            style={{
              ...OG_DISPLAY_STYLE,
              fontSize: size,
              letterSpacing: 0,
              margin: "14px 0 0 0",
              lineHeight: 1.1,
              display: "flex",
            }}
          >
            {top.text}
          </p>
          {/* The one lamp highlight in the image: the second headline line. */}
          <p
            style={{
              ...OG_DISPLAY_STYLE,
              fontSize: size,
              letterSpacing: 0,
              margin: 0,
              lineHeight: 1.22,
              paddingBottom: 6,
              color: C.lamp,
              display: "flex",
            }}
          >
            {bottom.text}
          </p>
          <p style={{ fontSize: subhead.fontSize, color: C.muted, margin: "14px 0 0 0", lineHeight: 1.4, maxWidth: 1000 }}>
            {subhead.text}
          </p>
          {facts.length > 0 && (
            <div style={{ display: "flex", gap: 12, marginTop: 22 }}>
              {facts.map((fact) => (
                <div
                  key={fact}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    ...OG_MONO_STYLE,
                    border: `1px solid ${C.ink}`,
                    padding: "8px 18px",
                    fontSize: 20,
                    color: C.muted,
                  }}
                >
                  {fact}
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
          <p style={{ ...OG_MONO_STYLE, fontSize: 20, color: C.muted, margin: 0 }}>{card.footerLeft}</p>
          <p style={{ ...OG_MONO_STYLE, fontSize: 20, color: C.muted, margin: 0 }}>{card.badge}</p>
        </div>
      </div>
    ),
    ogResponseOptions(cacheControl),
  );
}
