/**
 * The ranking card: the 1200x630 layout the Power Pulse and Manager Decisions
 * share images both draw. A spotlight panel at the left (one headline figure,
 * who or what it belongs to, and up to two smaller figures), and up to five
 * ranked rows at the right, each a name, one line of words and one figure.
 *
 * One template rather than two copies, for the reason lib/og/headline-card.tsx
 * gives: copies of a card layout drift. FF Beacon brand only: the night
 * palette, the brand faces, the wordmark. Rules in place of boxes, flat fills.
 *
 * EVERYTHING IT PRINTS ARRIVES AS A STRING. The callers hand over figures
 * already worded by the page's own formatters, so this file never formats a
 * number and can never print a missing one as a zero.
 *
 * SATORI DOES NOT ELLIPSIZE OR SHRINK TEXT, so every string that can be long
 * (a league name, a team name, a line of figures) goes through fitText with
 * the width of the box it sits in.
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
import { clip } from "./display-name";

/** Width of the spotlight panel's content box: 380 less the frame and padding. */
const SPOTLIGHT_WIDTH = 326;
/**
 * The width fitText is told a row's line of words has. The box itself is about
 * 474 px. fitText's per-character estimate is deliberately generous (0.55 em
 * at Medium), and a line of lowercase words and figures measured 0.46 em on a
 * rendered card, so the real width would shrink or clip lines that fit with
 * room to spare. 540 keeps a margin: 540 px of estimate is about 450 px drawn.
 */
const ROW_TEXT_WIDTH = 540;
/** Width of a row's figure column. */
const ROW_FIGURE_WIDTH = 112;
/**
 * Martian Mono is wider per character than the body face fitText measures, so
 * widths handed to fitText for mono figures are scaled down by this factor.
 */
const MONO_SCALE = 0.8;

export interface RankingCardSpotlight {
  /** Small uppercase line at the top: "Projected champion". */
  label: string;
  /** A team name, when the spotlight is about one team. */
  name?: string | null;
  /** "@handle" under the name. */
  owner?: string | null;
  /** The headline figure, already in words. */
  figure: string;
  /** What the figure is: "To win it all". */
  figureLabel: string;
  /** One line under the figure. */
  note?: string | null;
  /** Up to two smaller figures along the bottom of the panel. */
  extras?: { label: string; value: string }[];
  /** The headline figure's color. Lamp by default, violet ink for "purple". */
  accent?: "cyan" | "purple";
}

export interface RankingCardRow {
  key: string;
  /** The rank, or null for a row with no rank to print. */
  rank: number | null;
  name: string;
  owner: string | null;
  /** One line of words under the name. */
  detail: string;
  figureLabel: string;
  figure: string;
}

export interface RankingCard {
  /** Uppercase line at the top right: "POWER PULSE". */
  eyebrow: string;
  leagueName: string;
  /** The big title: "Power Pulse". */
  title: string;
  /** A short pill beside the title: "Through week 6". */
  chip: string | null;
  spotlight: RankingCardSpotlight;
  rows: RankingCardRow[];
  /** Printed bottom-left: what the rows are ordered by. */
  footerLeft: string;
}

export function renderRankingCard(card: RankingCard, cacheControl: string): ImageResponse {
  const s = card.spotlight;
  const accent = s.accent === "purple" ? C.violetInk : C.lamp;
  const leagueName = fitText(card.leagueName, { width: 600, maxSize: 26, minSize: 18, maxLines: 1, weight: 500 });
  const spotName = s.name
    ? fitText(s.name, { width: SPOTLIGHT_WIDTH, maxSize: 34, minSize: 22, maxLines: 2 })
    : null;
  const spotFigure = fitText(s.figure, { width: SPOTLIGHT_WIDTH, maxSize: 84, minSize: 36, maxLines: 1 });
  const spotNote = s.note
    ? fitText(s.note, { width: SPOTLIGHT_WIDTH, maxSize: 18, minSize: 14, maxLines: 2, weight: 500 })
    : null;
  const extras = (s.extras ?? []).slice(0, 2);
  const extraWidth = extras.length > 1 ? Math.floor((SPOTLIGHT_WIDTH - 16) / 2) : SPOTLIGHT_WIDTH;
  const rows = card.rows.slice(0, 5);

  return new ImageResponse(
    (
      <div style={{ ...OG_ROOT_STYLE, padding: "36px 52px 30px 52px" }}>
        <OgAccentBar />
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <OgBrandMark size={34} />
          <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end" }}>
            <div style={{ ...OG_MONO_STYLE, display: "flex", color: C.muted, fontSize: 16, letterSpacing: 3 }}>
              {card.eyebrow.toUpperCase()}
            </div>
            <div style={{ display: "flex", color: C.muted, fontSize: leagueName.fontSize, fontWeight: 500 }}>
              {leagueName.text}
            </div>
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 16, marginTop: 14 }}>
          <div style={{ ...OG_DISPLAY_STYLE, display: "flex", fontSize: 64, lineHeight: 1.05 }}>{card.title}</div>
          {card.chip && (
            <div
              style={{
                ...OG_MONO_STYLE,
                display: "flex",
                padding: "4px 14px",
                border: `1px solid ${C.ink}`,
                color: C.ink,
                fontSize: 18,
                letterSpacing: 2,
              }}
            >
              {card.chip.toUpperCase()}
            </div>
          )}
        </div>

        <div style={{ display: "flex", gap: 24, marginTop: 18, flex: 1 }}>
          {/* The spotlight: a 3 px ink rule across the top, no box. */}
          <div style={{ display: "flex", width: 380, borderTop: `3px solid ${C.ink}` }}>
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                justifyContent: "center",
                width: "100%",
                padding: "18px 24px 18px 0",
              }}
            >
              <div style={{ ...OG_MONO_STYLE, display: "flex", color: C.muted, fontSize: 16, letterSpacing: 2 }}>
                {s.label.toUpperCase()}
              </div>
              {spotName && (
                <div
                  style={{
                    ...OG_DISPLAY_STYLE,
                    display: "flex",
                    marginTop: 8,
                    fontSize: spotName.fontSize,
                    lineHeight: 1.1,
                  }}
                >
                  {spotName.text}
                </div>
              )}
              {s.owner && (
                <div style={{ display: "flex", marginTop: 4, color: C.muted, fontSize: 18, fontWeight: 500 }}>
                  {clip(s.owner, 30)}
                </div>
              )}
              <div
                style={{
                  ...OG_DISPLAY_STYLE,
                  display: "flex",
                  marginTop: 12,
                  fontSize: spotFigure.fontSize,
                  color: accent,
                  lineHeight: 1.05,
                }}
              >
                {spotFigure.text}
              </div>
              <div style={{ display: "flex", marginTop: 2, color: C.ink, fontSize: 20, fontWeight: 900 }}>
                {s.figureLabel}
              </div>
              {spotNote && (
                <div
                  style={{
                    display: "flex",
                    marginTop: 8,
                    color: C.muted,
                    fontSize: spotNote.fontSize,
                    fontWeight: 500,
                    lineHeight: 1.3,
                  }}
                >
                  {spotNote.text}
                </div>
              )}
              {extras.length > 0 && (
                <div
                  style={{
                    display: "flex",
                    gap: 16,
                    marginTop: 14,
                    paddingTop: 12,
                    borderTop: `1px solid ${C.ink}`,
                  }}
                >
                  {extras.map((extra) => {
                    const value = fitText(extra.value, { width: Math.floor(extraWidth * MONO_SCALE), maxSize: 30, minSize: 16, maxLines: 1 });
                    return (
                      <div key={extra.label} style={{ display: "flex", flexDirection: "column", width: extraWidth }}>
                        <div style={{ ...OG_MONO_STYLE, display: "flex", fontSize: value.fontSize }}>{value.text}</div>
                        <div style={{ display: "flex", color: C.muted, fontSize: 14, fontWeight: 500 }}>
                          {clip(extra.label, 22)}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          <div style={{ display: "flex", flexDirection: "column", flex: 1, gap: 10 }}>
            {rows.map((row, i) => {
              const name = fitText(row.name, { width: 300, maxSize: 24, minSize: 16, maxLines: 1 });
              const detail = fitText(row.detail, { width: ROW_TEXT_WIDTH, maxSize: 16, minSize: 12, maxLines: 1, weight: 500 });
              const figure = fitText(row.figure, {
                width: Math.floor(ROW_FIGURE_WIDTH * MONO_SCALE),
                maxSize: 30,
                minSize: 14,
                maxLines: 1,
              });
              return (
                <div
                  key={row.key}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 14,
                    padding: "6px 0",
                    borderBottom: `1px solid ${C.ink}`,
                    flex: 1,
                  }}
                >
                  <div
                    style={{
                      ...OG_DISPLAY_STYLE,
                      display: "flex",
                      width: 36,
                      justifyContent: "center",
                      fontSize: 32,
                      color: i === 0 ? C.ink : C.muted,
                    }}
                  >
                    {row.rank === null ? "" : String(row.rank)}
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", flex: 1, gap: 2 }}>
                    <div style={{ display: "flex", alignItems: "baseline", gap: 10 }}>
                      <div style={{ display: "flex", fontSize: name.fontSize, fontWeight: 900 }}>{name.text}</div>
                      {row.owner && (
                        <div style={{ display: "flex", color: C.muted, fontSize: 15, fontWeight: 500 }}>
                          {clip(row.owner, 18)}
                        </div>
                      )}
                    </div>
                    <div style={{ display: "flex", color: C.muted, fontSize: detail.fontSize, fontWeight: 500 }}>
                      {detail.text}
                    </div>
                  </div>
                  <div
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      alignItems: "flex-end",
                      width: ROW_FIGURE_WIDTH,
                      flexShrink: 0,
                    }}
                  >
                    <div style={{ ...OG_MONO_STYLE, display: "flex", fontSize: figure.fontSize }}>{figure.text}</div>
                    <div style={{ ...OG_MONO_STYLE, display: "flex", color: C.muted, fontSize: 12, letterSpacing: 1 }}>
                      {row.figureLabel.toUpperCase()}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            marginTop: 16,
            color: C.muted,
            fontSize: 20,
            fontWeight: 500,
          }}
        >
          <div style={{ display: "flex" }}>{clip(card.footerLeft, 80)}</div>
          <div style={{ display: "flex", color: C.ink, fontWeight: 900 }}>ffbeacon.com</div>
        </div>
      </div>
    ),
    ogResponseOptions(cacheControl),
  );
}
