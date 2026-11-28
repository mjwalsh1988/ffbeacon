/**
 * The ranking card: the 1200x630 layout the Power Pulse and Manager Decisions
 * share images both draw. A spotlight panel at the left (one headline figure,
 * who or what it belongs to, and up to two smaller figures), and up to five
 * ranked rows at the right, each a name, one line of words and one figure.
 *
 * One template rather than two copies, for the reason lib/og/headline-card.tsx
 * gives: copies of a card layout drift. FF Beacon brand only: the beacon
 * gradient, Geist, the wordmark. No gold.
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
  OG_GRADIENT,
  OG_ROOT_STYLE,
  OgAccentBar,
  OgBrandMark,
  ogResponseOptions,
} from "./brand";
import { clip } from "./display-name";

const PANEL = "#0B0B14";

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
  /** The headline figure's color. Cyan by default. */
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
  const accent = s.accent === "purple" ? C.purple : C.cyan;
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
        <div
          style={{
            position: "absolute",
            top: -160,
            left: -120,
            width: 560,
            height: 560,
            borderRadius: 280,
            background: "radial-gradient(circle, rgba(168,85,247,0.30) 0%, rgba(168,85,247,0) 70%)",
          }}
        />

        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <OgBrandMark size={34} />
          <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end" }}>
            <div style={{ display: "flex", color: C.cyan, fontSize: 16, fontWeight: 900, letterSpacing: 3 }}>
              {card.eyebrow.toUpperCase()}
            </div>
            <div style={{ display: "flex", color: C.inkMuted, fontSize: leagueName.fontSize, fontWeight: 500 }}>
              {leagueName.text}
            </div>
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 16, marginTop: 14 }}>
          <div style={{ display: "flex", fontSize: 54, fontWeight: 900, letterSpacing: -1 }}>{card.title}</div>
          {card.chip && (
            <div
              style={{
                display: "flex",
                padding: "4px 14px",
                borderRadius: 999,
                background: "rgba(168,85,247,0.22)",
                color: C.purple,
                fontSize: 18,
                fontWeight: 900,
                letterSpacing: 2,
              }}
            >
              {card.chip.toUpperCase()}
            </div>
          )}
        </div>

        <div style={{ display: "flex", gap: 24, marginTop: 18, flex: 1 }}>
          {/* The spotlight. A gradient frame drawn as a padded gradient box
              with the panel inside it, which satori renders reliably. */}
          <div style={{ display: "flex", width: 380, padding: 3, borderRadius: 24, background: OG_GRADIENT }}>
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                justifyContent: "center",
                width: "100%",
                borderRadius: 21,
                background: PANEL,
                padding: "18px 24px",
              }}
            >
              <div style={{ display: "flex", color: C.cyan, fontSize: 16, fontWeight: 900, letterSpacing: 2 }}>
                {s.label.toUpperCase()}
              </div>
              {spotName && (
                <div
                  style={{
                    display: "flex",
                    marginTop: 8,
                    fontSize: spotName.fontSize,
                    fontWeight: 900,
                    lineHeight: 1.1,
                  }}
                >
                  {spotName.text}
                </div>
              )}
              {s.owner && (
                <div style={{ display: "flex", marginTop: 4, color: C.inkMuted, fontSize: 18, fontWeight: 500 }}>
                  {clip(s.owner, 30)}
                </div>
              )}
              <div
                style={{
                  display: "flex",
                  marginTop: 12,
                  fontSize: spotFigure.fontSize,
                  fontWeight: 900,
                  color: accent,
                  letterSpacing: -2,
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
                    color: C.inkMuted,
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
                    borderTop: `1px solid ${C.line}`,
                  }}
                >
                  {extras.map((extra) => {
                    const value = fitText(extra.value, { width: extraWidth, maxSize: 30, minSize: 16, maxLines: 1 });
                    return (
                      <div key={extra.label} style={{ display: "flex", flexDirection: "column", width: extraWidth }}>
                        <div style={{ display: "flex", fontSize: value.fontSize, fontWeight: 900 }}>{value.text}</div>
                        <div style={{ display: "flex", color: C.inkMuted, fontSize: 14, fontWeight: 500 }}>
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
              const figure = fitText(row.figure, { width: ROW_FIGURE_WIDTH, maxSize: 30, minSize: 14, maxLines: 1 });
              return (
                <div
                  key={row.key}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 14,
                    padding: "6px 18px",
                    borderRadius: 18,
                    background: PANEL,
                    border: `1px solid ${C.line}`,
                    flex: 1,
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      width: 36,
                      justifyContent: "center",
                      fontSize: 28,
                      fontWeight: 900,
                      color: i === 0 ? C.cyan : i === 1 ? C.purple : C.inkSubtle,
                    }}
                  >
                    {row.rank === null ? "" : String(row.rank)}
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", flex: 1, gap: 2 }}>
                    <div style={{ display: "flex", alignItems: "baseline", gap: 10 }}>
                      <div style={{ display: "flex", fontSize: name.fontSize, fontWeight: 900 }}>{name.text}</div>
                      {row.owner && (
                        <div style={{ display: "flex", color: C.inkSubtle, fontSize: 15, fontWeight: 500 }}>
                          {clip(row.owner, 18)}
                        </div>
                      )}
                    </div>
                    <div style={{ display: "flex", color: C.inkMuted, fontSize: detail.fontSize, fontWeight: 500 }}>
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
                    <div style={{ display: "flex", fontSize: figure.fontSize, fontWeight: 900, letterSpacing: -0.5 }}>
                      {figure.text}
                    </div>
                    <div style={{ display: "flex", color: C.inkSubtle, fontSize: 12, fontWeight: 900, letterSpacing: 1 }}>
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
            color: C.inkMuted,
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
