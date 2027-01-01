/**
 * The two draft card pictures (design spec 2, part A5): the wide one a link preview
 * shows, and the tall one that fills a phone story.
 *
 * SERVER ONLY, and drawn by satori, not a browser: every box is a flex box with a set
 * size. The night edition always, FF Beacon brand only, from the same palette, fonts
 * and text fitting as the Game Plan picture. What may be shown is DraftCardData and
 * nothing else. A photo that did not load leaves a square in the position color with
 * the position's letters.
 */

import { gradeText } from "@/lib/draft-grading/scale";
import {
  bestSteal,
  figureWords,
  placeWords,
  stealFacts,
  type CardPlayer,
  type CardSteal,
  type DraftCardData,
} from "@/lib/mock-draft/draft-card";
import { ordinal } from "@/lib/league-team-status";
import { placesWords } from "@/lib/mock-draft/pick-value";
import { displayName } from "@/lib/og/display-name";
import {
  fitText,
  OG_COLORS as C,
  OG_DISPLAY_STYLE,
  OG_MONO_STYLE,
  OG_POSITION_COLORS,
  OG_ROOT_STYLE,
  OgBrandMark,
} from "@/lib/og/brand";

export const STORY_SIZE = { width: 1080, height: 1920 } as const;

const TOOL_ADDRESS = "ffbeacon.com/tools/mock-draft";
const NO_STEALS = "No steals in this draft";
const STEALS_UNKNOWN = "Steals were not worked out for this draft";
const NO_VALUE = "No market value";
/** One mono character, as a part of the font size. */
const MONO_WIDTH = 0.7;

/** Photos by player id and team marks by teamMarkKey, as data. Null when one did not load. */
export type CardImages = Readonly<Record<string, string | null>>;

export interface DraftCardImageProps {
  card: DraftCardData;
  images: CardImages;
}

export const teamMarkKey = (team: string) => `team-${team}`;

/** Lines already broken, and the size they fit at. Satori never has to wrap them. */
interface FittedLines {
  lines: string[];
  fontSize: number;
}

/** Character widths as a part of the font size, on the wide side of what each face draws. */
const displayWidth = (char: string) =>
  /[WM]/i.test(char) ? 0.82 : /[ .,'I]/i.test(char) ? 0.26 : /[\x20-\x7e]/.test(char) ? 0.5 : 1;
const boldWidth = (char: string) =>
  /[WMm]/.test(char) ? 0.95 : /[ .,'Iijl]/.test(char) ? 0.32 : /[\x20-\x7e]/.test(char) ? 0.63 : 1;

type CharWidth = (char: string) => number;
const widthOf = (text: string, char: CharWidth) => [...text].reduce((sum, c) => sum + char(c), 0);

const wordsOf = (text: string) => text.match(/[^\s-]*(?:-|\s+|$)/g) ?? [];

/** Breaks after a space or a hyphen, and inside a word only when the word is wider than a line. */
function breakLines(text: string, room: number, char: CharWidth): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of wordsOf(text)) {
    if (line && widthOf((line + word).trimEnd(), char) > room) {
      lines.push(line.trimEnd());
      line = "";
    }
    for (const c of word) {
      if (line && widthOf(line + c.trim(), char) > room) {
        lines.push(line.trimEnd());
        line = "";
      }
      line += c;
    }
  }
  if (line.trim()) lines.push(line.trimEnd());
  return lines;
}

/** The largest size that fits. At the smallest size there may be more lines than asked for. */
function fitLines(
  text: string,
  { width, maxSize, minSize, maxLines }: { width: number; maxSize: number; minSize: number; maxLines: number },
  char: CharWidth,
): FittedLines {
  const longest = Math.max(...wordsOf(text).map((word) => widthOf(word.trim(), char)));
  for (let fontSize = maxSize; ; fontSize -= 1) {
    const room = width / fontSize;
    const lines = breakLines(text, room, char);
    // A word is broken only when it is too wide even at the smallest size.
    if ((lines.length <= maxLines && longest <= room) || fontSize <= minSize) return { lines, fontSize };
  }
}

/** One line as large as it will go, or two smaller ones that take the same height. */
function fitName(name: string, width: number, one: [number, number], two: [number, number]): FittedLines {
  const text = name.toUpperCase();
  const single = fitLines(text, { width, maxSize: one[0], minSize: one[1], maxLines: 1 }, displayWidth);
  return single.lines.length > 1
    ? fitLines(text, { width, maxSize: two[0], minSize: two[1], maxLines: 2 }, displayWidth)
    : single;
}

/** A player's name on up to `maxLines` lines. A name too long for that loses its first name first. */
function fitPlayer(name: string, width: number, maxSize: number, minSize: number, maxLines: number): FittedLines {
  const size = { width, maxSize, minSize, maxLines };
  const whole = fitLines(name, size, boldWidth);
  if (whole.lines.length <= maxLines) return whole;
  const initial = fitLines(displayName(name, name.length - 1), size, boldWidth);
  if (initial.lines.length <= maxLines) return initial;
  const short = displayName(name, Math.floor((width * maxLines) / (minSize * 0.75)));
  return { lines: breakLines(short, width / minSize, boldWidth).slice(0, maxLines), fontSize: minSize };
}

/** Each line in its own box. */
function Lines({ fitted, style }: { fitted: FittedLines; style: React.CSSProperties }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", fontSize: fitted.fontSize, whiteSpace: "nowrap", ...style }}>
      {fitted.lines.map((line, index) => (
        <div key={index} style={{ display: "flex" }}>
          {line}
        </div>
      ))}
    </div>
  );
}

/** The size at which one line of mono text fits. */
function monoSize(text: string, width: number, max: number, min: number): number {
  return Math.max(min, Math.min(max, Math.floor(width / (text.length * MONO_WIDTH))));
}

function Label({ text, size, color = C.muted }: { text: string; size: number; color?: string }) {
  return (
    <div
      style={{
        display: "flex",
        fontSize: size,
        fontWeight: 900,
        lineHeight: 1.2,
        letterSpacing: "0.08em",
        textTransform: "uppercase",
        whiteSpace: "nowrap",
        color,
      }}
    >
      {text}
    </div>
  );
}

function Mono({ text, size, color = C.ink }: { text: string; size: number; color?: string }) {
  return (
    <div style={{ ...OG_MONO_STYLE, display: "flex", fontSize: size, lineHeight: 1.25, whiteSpace: "nowrap", color }}>
      {text}
    </div>
  );
}

function positionColor(position: string): string {
  return OG_POSITION_COLORS[position] ?? C.muted;
}

function Photo({ player, images, size }: { player: CardPlayer; images: CardImages; size: number }) {
  const src = images[player.playerId];
  if (!src) {
    return (
      <div
        style={{
          display: "flex",
          flexShrink: 0,
          width: size,
          height: size,
          alignItems: "center",
          justifyContent: "center",
          background: positionColor(player.position),
          color: C.ground,
          fontSize: Math.round(size * 0.34),
          fontWeight: 900,
        }}
      >
        {player.position}
      </div>
    );
  }
  return (
    <div style={{ display: "flex", flexShrink: 0, width: size, height: size, background: C.ground }}>
      {/* Satori renders plain img elements only; next/image cannot run here. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} width={size} height={size} style={{ width: size, height: size, objectFit: "cover" }} alt="" />
    </div>
  );
}

function TeamMark({ player, images, size }: { player: CardPlayer; images: CardImages; size: number }) {
  // A defense's photo is its team mark already.
  const src = player.nflTeam && player.position !== "DEF" ? images[teamMarkKey(player.nflTeam)] : null;
  if (!src) return null;
  return (
    // The Carolina mark is black, so it gets a light tile.
    <div style={{ display: "flex", width: size, height: size, background: player.nflTeam === "CAR" ? C.ink : "transparent" }}>
      {/* Satori renders plain img elements only; next/image cannot run here. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} width={size} height={size} style={{ width: size, height: size, objectFit: "contain" }} alt="" />
    </div>
  );
}

function PositionTag({ position }: { position: string }) {
  return (
    <div
      style={{
        display: "flex",
        padding: "3px 9px",
        background: positionColor(position),
        color: C.ground,
        fontSize: 18,
        fontWeight: 900,
        lineHeight: 1.2,
      }}
    >
      {position}
    </div>
  );
}

/** "2.4x": the measure steals are in order by, which the card's page says in words. */
const timesShort = (times: number) => `${times.toFixed(1)}x`;

const valueWords = (value: number | null) => (value === null ? NO_VALUE : `${figureWords(value)} value`);

interface PlayerCardSize {
  width: number;
  height: number;
  photo: number;
}

/** The bar over the steal's tile, in place of the position rule. */
const STEAL_BAR = 30;

/**
 * One designed player card: position rule, photo, team mark, name, pick and value. The
 * best steal is the one lamp tile, with its facts where the value would be.
 */
function DraftCardPlayer({
  player,
  images,
  steal,
  size,
}: {
  player: CardPlayer;
  images: CardImages;
  /** Set on the tile of the team's best steal. */
  steal: CardSteal | null;
  size: PlayerCardSize;
}) {
  const beside = size.width - size.photo - 24;
  const name = fitPlayer(player.name, beside, 26, 18, 2);
  return (
    <div style={{ display: "flex", flexDirection: "column", width: size.width, height: size.height, background: C.wash }}>
      {steal ? (
        <div
          style={{
            display: "flex",
            width: size.width,
            height: STEAL_BAR,
            alignItems: "center",
            padding: "0 12px",
            background: C.lamp,
            color: C.onLamp,
            fontSize: 20,
            fontWeight: 900,
            whiteSpace: "nowrap",
          }}
        >
          Steal of my draft
        </div>
      ) : (
        <div style={{ display: "flex", width: size.width, height: 6, background: positionColor(player.position) }} />
      )}
      <div style={{ display: "flex", width: size.width, height: size.photo, background: C.ground }}>
        <Photo player={player} images={images} size={size.photo} />
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            width: size.width - size.photo,
            height: size.photo,
            padding: "8px 12px",
            background: C.wash,
          }}
        >
          <div style={{ display: "flex", width: beside, height: 34, justifyContent: "space-between", alignItems: "flex-start" }}>
            <PositionTag position={player.position} />
            <TeamMark player={player} images={images} size={34} />
          </div>
          <Lines fitted={name} style={{ width: beside, fontWeight: 900, lineHeight: 1.08 }} />
        </div>
      </div>
      {steal ? (
        <div
          style={{
            display: "flex",
            flex: 1,
            justifyContent: "space-between",
            alignItems: "center",
            padding: "0 12px",
            background: C.lamp,
            color: C.onLamp,
          }}
        >
          <div style={{ display: "flex", flexDirection: "column" }}>
            <Mono text={`Ranked ${ordinal(steal.rank)}`} size={15} color={C.onLamp} />
            <Mono text={`Taken ${ordinal(steal.place)}`} size={15} color={C.onLamp} />
            <Mono text={placesWords(steal.places)} size={15} color={C.onLamp} />
          </div>
          <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end" }}>
            <div style={{ ...OG_DISPLAY_STYLE, display: "flex", fontSize: 40, lineHeight: 0.9 }}>{timesShort(steal.times)}</div>
            <div style={{ display: "flex", fontSize: 15, fontWeight: 900, lineHeight: 1.1 }}>steal mark</div>
          </div>
        </div>
      ) : (
        <div
          style={{
            display: "flex",
            flex: 1,
            flexDirection: "column",
            padding: "8px 12px 0",
            borderTop: `1px solid ${C.ruleSoft}`,
          }}
        >
          <Mono text={`Pick ${player.pick}`} size={20} color={C.muted} />
          <Mono text={valueWords(player.value)} size={20} />
        </div>
      )}
    </div>
  );
}

/** The best steal first, then the best starters. */
function PlayerCards({ card, images, count, size }: DraftCardImageProps & { count: number; size: PlayerCardSize }) {
  const best = bestSteal(card);
  const others = card.featured.filter((player) => player.playerId !== best?.player.playerId);
  const tiles = [
    ...(best ? [best] : []),
    ...others.map((player) => ({ player, steal: null })),
  ].slice(0, count);
  return (
    <div style={{ display: "flex", gap: 16, height: size.height }}>
      {tiles.map(({ player, steal }) => (
        <DraftCardPlayer key={player.playerId} player={player} images={images} steal={steal} size={size} />
      ))}
    </div>
  );
}

/** The place among the teams as a row of blocks. */
function PlaceBlocks({ place, teams, width, height }: { place: number; teams: number; width: number; height: number }) {
  return (
    <div style={{ display: "flex", width, height, gap: 4 }}>
      {Array.from({ length: teams }, (_, index) => (
        <div
          key={index}
          style={{
            display: "flex",
            flex: 1,
            height,
            background: index + 1 === place ? C.lamp : "transparent",
            border: `1px solid ${index + 1 === place ? C.lamp : C.onViolet}`,
          }}
        />
      ))}
    </div>
  );
}

interface GradePanelSize {
  width: number;
  height: number;
  label: number;
  letter: [number, number];
  /** The size of "No grade". */
  none: number;
  place: number;
  /** The height of the place blocks. */
  blocks: number;
  /** The letter's own column, with the rest beside it. Null puts them in one column. */
  beside: number | null;
}

function GradePanel({ card, size }: { card: DraftCardData; size: GradePanelSize }) {
  const pad = 22;
  const gap = 18;
  const { grade } = card;
  const beside = grade ? size.beside : null;
  const inner = size.width - pad * 2;
  const restWidth = beside === null ? inner : inner - beside - gap;
  const fitted = fitLines(
    (grade ? gradeText(grade.letter) : "No grade").toUpperCase(),
    {
      width: beside ?? inner,
      maxSize: grade ? size.letter[0] : size.none,
      minSize: grade ? size.letter[1] : size.none,
      maxLines: 1,
    },
    displayWidth,
  );
  const where = placeWords(card) ?? "";
  // "Tied for 1st of 12" is twice as long as "1st of 12", so it is set smaller to stay on one line.
  const placeSize = Math.min(size.place, Math.floor(restWidth / (where.length * 0.56)));
  const label = <Label text="Draft grade" size={size.label} color={C.onViolet} />;
  const letter = <Lines fitted={fitted} style={{ ...OG_DISPLAY_STYLE, lineHeight: 0.98, color: C.lamp }} />;
  const rest = grade && (
    <div style={{ display: "flex", flexDirection: "column", width: restWidth }}>
      <div style={{ display: "flex", fontSize: placeSize, fontWeight: 900, lineHeight: 1.2, whiteSpace: "nowrap" }}>{where}</div>
      <div style={{ display: "flex", marginTop: 8 }}>
        <PlaceBlocks place={grade.rank} teams={card.teams} width={restWidth} height={size.blocks} />
      </div>
    </div>
  );
  return (
    <div
      style={{
        display: "flex",
        flexDirection: beside === null ? "column" : "row",
        justifyContent: beside === null ? "center" : "flex-start",
        alignItems: beside === null ? "flex-start" : "center",
        width: size.width,
        height: size.height,
        flexShrink: 0,
        padding: `0 ${pad}px`,
        background: C.violet,
        color: C.onViolet,
      }}
    >
      {beside === null ? (
        <div style={{ display: "flex", flexDirection: "column" }}>
          {label}
          {letter}
          {rest}
        </div>
      ) : (
        <div style={{ display: "flex", alignItems: "center" }}>
          <div style={{ display: "flex", width: beside, marginRight: gap }}>{letter}</div>
          <div style={{ display: "flex", flexDirection: "column", width: restWidth }}>
            {label}
            {rest}
          </div>
        </div>
      )}
    </div>
  );
}

function BrandRow({ height, mark, size }: { height: number; mark: number; size: number }) {
  return (
    <div style={{ display: "flex", height, alignItems: "center", justifyContent: "space-between" }}>
      <OgBrandMark size={mark} />
      <Mono text="Mock Draft Room" size={size} color={C.muted} />
    </div>
  );
}

const starterNames = (card: DraftCardData) =>
  card.starters.flatMap((spot) => (spot.player ? [spot.player.name] : [])).join(", ") || "Every spot is empty";

// ---- 1200 x 630 ------------------------------------------------------------

const WIDE_WIDTH = 1112;
const COLUMN_GAP = 32;
const WIDE_PLAYER: PlayerCardSize = { width: 266, height: 206, photo: 112 };

function StripItem({ width, title, line, mono = false }: { width: number; title: string; line: string; mono?: boolean }) {
  const top = mono
    ? fitPlayer(title, width, 22, 17, 1)
    : fitLines(title, { width, maxSize: 22, minSize: 17, maxLines: 1 }, boldWidth);
  return (
    <div style={{ display: "flex", flexDirection: "column", width }}>
      <Lines fitted={top} style={{ fontWeight: 900, lineHeight: 1.25 }} />
      {mono ? (
        <Mono text={line} size={monoSize(line, width, 18, 14)} color={C.muted} />
      ) : (
        <div
          style={{
            display: "flex",
            fontSize: fitText(line, { width: width * 1.1, maxSize: 18, minSize: 14, maxLines: 1, weight: 500 }).fontSize,
            lineHeight: 1.25,
            color: C.muted,
            whiteSpace: "nowrap",
          }}
        >
          {line}
        </div>
      )}
    </div>
  );
}

function StripColumn({
  label,
  width,
  more,
  children,
}: {
  label: string;
  width: number;
  /** How many did not fit. */
  more: number;
  children: React.ReactNode;
}) {
  return (
    <div
      style={{ display: "flex", flexDirection: "column", width, height: 100, paddingTop: 10, borderTop: `1px solid ${C.ruleSoft}` }}
    >
      <div style={{ display: "flex", width, justifyContent: "space-between" }}>
        <Label text={label} size={16} />
        {more > 0 && <div style={{ display: "flex", fontSize: 16, color: C.muted }}>{`and ${more} more`}</div>}
      </div>
      <div style={{ display: "flex", width, marginTop: 8, gap: 16 }}>{children}</div>
    </div>
  );
}

function LineupStrip({ card, width }: { card: DraftCardData; width: number }) {
  const names = fitText(starterNames(card), { width, maxSize: 22, minSize: 17, maxLines: 2, weight: 500 });
  return (
    <StripColumn label="Starting lineup" width={width} more={0}>
      <div style={{ display: "flex", width, fontSize: names.fontSize, lineHeight: 1.3 }}>{names.text}</div>
    </StripColumn>
  );
}

/** Awards and the steals the lamp tile does not hold, or the lineup by name when there is neither. */
function WideStrip({ card }: { card: DraftCardData }) {
  const awards = card.awards ?? [];
  const steals = card.steals?.slice(1) ?? [];
  if (awards.length === 0 && steals.length === 0) return <LineupStrip card={card} width={WIDE_WIDTH} />;
  const half = (WIDE_WIDTH - COLUMN_GAP) / 2;
  // With its one steal in the tile, there is nothing to list beside the awards.
  const listsSteals = steals.length > 0 || card.steals?.length !== 1;
  // One award by itself leaves half the strip, which the lineup takes.
  const listsLineup = !listsSteals && awards.length === 1;
  const awardsWidth = listsSteals || listsLineup ? half : WIDE_WIDTH;
  const awardsShown = listsSteals ? 2 : 3;
  const stealsWidth = awards.length > 0 ? half : WIDE_WIDTH;
  const stealsShown = awards.length > 0 ? 2 : 3;
  const itemWidth = (width: number, count: number) => Math.floor((width - 16 * (count - 1)) / count);
  return (
    <div style={{ display: "flex", gap: COLUMN_GAP, height: 100 }}>
      {awards.length > 0 && (
        <StripColumn label={awards.length === 1 ? "Award" : "Awards"} width={awardsWidth} more={awards.length - awardsShown}>
          {awards.slice(0, awardsShown).map((award) => (
            <StripItem
              key={award.title}
              width={itemWidth(awardsWidth, Math.min(awards.length, awardsShown))}
              title={award.title}
              // One award has the room for what won it.
              line={awards.length === 1 ? (award.metric ?? award.category) : award.category}
            />
          ))}
        </StripColumn>
      )}
      {listsLineup && <LineupStrip card={card} width={half} />}
      {listsSteals && (
        <StripColumn label={steals.length === 0 ? "Steals" : "More steals"} width={stealsWidth} more={steals.length - stealsShown}>
          {steals.length === 0 ? (
            <div style={{ display: "flex", fontSize: 20, color: C.muted }}>
              {card.steals === null ? STEALS_UNKNOWN : NO_STEALS}
            </div>
          ) : (
            steals.slice(0, stealsShown).map((steal) => (
              <StripItem
                key={steal.playerId}
                width={itemWidth(stealsWidth, stealsShown)}
                title={steal.name}
                line={`${placesWords(steal.places)}, ${timesShort(steal.times)} steal mark`}
                mono
              />
            ))
          )}
        </StripColumn>
      )}
    </div>
  );
}

const WIDE_GRADE: GradePanelSize = {
  width: 400,
  height: 140,
  label: 18,
  letter: [132, 76],
  none: 64,
  place: 28,
  blocks: 26,
  beside: 150,
};

/** 1200 by 630. */
export function DraftCardWide({ card, images }: DraftCardImageProps) {
  const nameWidth = WIDE_WIDTH - WIDE_GRADE.width - COLUMN_GAP;
  const name = fitName(card.name, nameWidth, [64, 48], [42, 32]);
  const facts = `${card.teams} teams, ${card.rounds} rounds, ${card.formatName}`;
  return (
    <div style={{ ...OG_ROOT_STYLE, padding: "26px 44px", gap: 12 }}>
      <BrandRow height={40} mark={32} size={18} />
      <div style={{ display: "flex", height: 140, justifyContent: "space-between", borderTop: `1px solid ${C.ruleSoft}` }}>
        <div style={{ display: "flex", flexDirection: "column", justifyContent: "center", width: nameWidth }}>
          <Label text="Dynasty startup mock draft" size={18} color={C.lamp} />
          <Lines fitted={name} style={{ ...OG_DISPLAY_STYLE, width: nameWidth, margin: "5px 0", lineHeight: 0.96 }} />
          <Mono text={facts} size={monoSize(facts, nameWidth, 20, 14)} color={C.muted} />
        </div>
        <GradePanel card={card} size={WIDE_GRADE} />
      </div>
      <PlayerCards card={card} images={images} count={4} size={WIDE_PLAYER} />
      <WideStrip card={card} />
      <div
        style={{ display: "flex", height: 34, alignItems: "flex-end", justifyContent: "space-between", borderTop: `1px solid ${C.ruleSoft}` }}
      >
        <Mono text={`Values from ${card.valueSourceName}`} size={18} color={C.muted} />
        <Mono text={TOOL_ADDRESS} size={18} color={C.muted} />
      </div>
    </div>
  );
}

// ---- 1080 x 1920 -----------------------------------------------------------

const STORY_PAD = 56;
const STORY_WIDTH = STORY_SIZE.width - STORY_PAD * 2;
const STORY_PLAYER: PlayerCardSize = { width: 312, height: 248, photo: 140 };
const STORY_HEADING = 40;
const MAX_ROWS = 10;
const MAX_ITEMS = 2;
const ITEM_HEIGHT = { min: 66, max: 78 };
const ROW_HEIGHT = { min: 48, max: 66 };
const STORY_GAP = 22;
/** The value columns with the line that explains them. */
const CHART_HEIGHT = { min: 110, good: 180, max: 240 };
const CHART_KEY = 30;
const STORY_HEAD = 240;
const STORY_GRADE: GradePanelSize = {
  width: 312,
  height: STORY_HEAD,
  label: 24,
  letter: [112, 64],
  none: 64,
  place: 30,
  blocks: 26,
  beside: null,
};
/** Brand row, letterhead, player cards and footer. */
const STORY_FIXED = 72 + STORY_HEAD + 248 + 72;

function StorySection({ label, height, children }: { label: string; height: number; children: React.ReactNode }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", width: STORY_WIDTH, height }}>
      <div style={{ display: "flex", height: STORY_HEADING, borderBottom: `1px solid ${C.rule}` }}>
        <Label text={label} size={24} />
      </div>
      {children}
    </div>
  );
}

function StoryItem({
  title,
  line,
  height,
  mono = false,
}: {
  title: string;
  line: string;
  height: number;
  mono?: boolean;
}) {
  const top = fitText(title, { width: STORY_WIDTH, maxSize: 30, minSize: 24, maxLines: 1 });
  return (
    <div style={{ display: "flex", flexDirection: "column", justifyContent: "center", height, borderBottom: `1px solid ${C.ruleSoft}` }}>
      <div style={{ display: "flex", fontSize: top.fontSize, fontWeight: 900, lineHeight: 1.15 }}>{top.text}</div>
      {mono ? (
        <Mono text={line} size={22} color={C.muted} />
      ) : (
        <div style={{ display: "flex", fontSize: 22, lineHeight: 1.2, color: C.muted }}>
          {fitText(line, { width: STORY_WIDTH, maxSize: 22, minSize: 22, maxLines: 1, weight: 500 }).text}
        </div>
      )}
    </div>
  );
}

function StoryRow({ spot, images, height }: { spot: DraftCardData["starters"][number]; images: CardImages; height: number }) {
  const { player } = spot;
  const name = player && fitPlayer(player.name, 420, 26, 20, 1);
  return (
    <div style={{ display: "flex", alignItems: "center", height, borderBottom: `1px solid ${C.ruleSoft}` }}>
      <div style={{ display: "flex", width: 80 }}>
        <Mono text={spot.slot === "SUPER_FLEX" ? "SF" : spot.slot} size={20} color={C.muted} />
      </div>
      {player ? (
        <Photo player={player} images={images} size={40} />
      ) : (
        <div style={{ display: "flex", width: 40, height: 40, border: `1px dashed ${C.rule}` }} />
      )}
      <div style={{ display: "flex", flex: 1, marginLeft: 16, color: player ? C.ink : C.muted }}>
        <Lines fitted={name ?? { lines: ["Empty"], fontSize: 26 }} style={{}} />
      </div>
      {player && (
        <div style={{ display: "flex", alignItems: "center" }}>
          <Mono text={`Pick ${player.pick}`} size={20} color={C.muted} />
          <div style={{ display: "flex", width: 190, justifyContent: "flex-end" }}>
            {player.value === null ? (
              <div style={{ display: "flex", fontSize: 20, color: C.muted }}>{NO_VALUE}</div>
            ) : (
              <Mono text={figureWords(player.value)} size={22} />
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/** Each pick as a column on a center line: up lasted past his rank, down was taken early. Steals are lamp. */
function StoryValue({ card, height }: { card: DraftCardData; height: number }) {
  const gaps = card.valueByPick.map((one) => one.gap ?? 0);
  const stolen = new Set(card.steals?.map((steal) => steal.playerId));
  const fill = (playerId: string | null) =>
    playerId !== null && stolen.has(playerId)
      ? { background: C.lamp }
      : { background: C.wash, border: `2px solid ${C.ink}` };
  const most = Math.max(1, ...gaps);
  const least = Math.max(0, ...gaps.map((gap) => -gap));
  // One scale both ways, with the line placed so that the tallest column each way fits.
  const plot = height - CHART_KEY - 6;
  const unit = plot / (most + least);
  const up = Math.max(12, Math.round(most * unit));
  const down = plot - up;
  const tall = (gap: number) => Math.max(3, Math.min(gap > 0 ? up - 2 : down, Math.round(Math.abs(gap) * unit)));
  return (
    <div style={{ display: "flex", flexDirection: "column", width: STORY_WIDTH, height }}>
      <div style={{ display: "flex", width: STORY_WIDTH, height: plot, gap: 6 }}>
        {card.valueByPick.map(({ pick, gap, playerId }) => (
          <div key={pick} style={{ display: "flex", flexDirection: "column", flex: 1, height: plot }}>
            <div style={{ display: "flex", height: up, alignItems: "flex-end", borderBottom: `2px solid ${C.ink}` }}>
              {gap !== null && gap > 0 && <div style={{ display: "flex", flex: 1, height: tall(gap), ...fill(playerId) }} />}
              {gap === null && (
                <div style={{ display: "flex", flex: 1, height: 8, border: `1px dashed ${C.muted}` }} />
              )}
            </div>
            <div style={{ display: "flex", height: down, alignItems: "flex-start" }}>
              {gap !== null && gap < 0 && (
                <div style={{ display: "flex", flex: 1, height: tall(gap), border: `2px dashed ${C.muted}` }} />
              )}
            </div>
          </div>
        ))}
      </div>
      <div style={{ display: "flex", height: CHART_KEY + 6, alignItems: "flex-end", fontSize: 20, lineHeight: 1.2, color: C.muted }}>
        {`Up: lasted past his rank. Down: taken before it.${stolen.size > 0 ? " Yellow: a steal." : ""}`}
      </div>
    </div>
  );
}

/** 1080 by 1920. Height a missing section leaves goes to the chart, then the rows, then the gaps. */
export function DraftCardStory({ card, images }: DraftCardImageProps) {
  const headWidth = 560;
  const name = fitName(card.name, headWidth, [92, 66], [56, 36]);
  const awards = card.awards ?? [];
  // The best one has the lamp tile.
  const steals = card.steals?.slice(1) ?? [];
  const listsSteals = steals.length > 0 || card.steals?.length !== 1;
  const charted = card.valueByPick.some((one) => one.gap !== null);
  const shown = card.starters.length > MAX_ROWS ? MAX_ROWS - 1 : card.starters.length;
  const hidden = card.starters.length - shown;
  const rows = shown + (hidden > 0 ? 1 : 0);
  const awardRows = Math.min(MAX_ITEMS, awards.length);
  const stealRows = listsSteals ? Math.max(1, Math.min(MAX_ITEMS, steals.length)) : 0;
  const sections = 1 + [awardRows > 0, listsSteals, charted].filter(Boolean).length;
  const free =
    STORY_SIZE.height - STORY_PAD * 2 - STORY_FIXED - STORY_HEADING * sections - STORY_GAP * (sections + 3);
  const share = (space: number, count: number, { min, max }: { min: number; max: number }) =>
    Math.max(min, Math.min(max, Math.floor(space / Math.max(1, count))));
  const items = awardRows + stealRows;
  const chartLeast = charted ? CHART_HEIGHT.min : 0;
  const itemHeight = share(free - chartLeast - rows * ROW_HEIGHT.min, items, ITEM_HEIGHT);
  // The rows grow once the chart has a good height.
  const chartGood = charted ? CHART_HEIGHT.good : 0;
  const rowHeight = share(free - chartGood - itemHeight * items, rows, ROW_HEIGHT);
  const chartHeight = share(free - itemHeight * items - rowHeight * rows, 1, CHART_HEIGHT);

  return (
    <div style={{ ...OG_ROOT_STYLE, padding: STORY_PAD, justifyContent: "space-between" }}>
      <BrandRow height={72} mark={44} size={24} />
      <div style={{ display: "flex", width: STORY_WIDTH, height: STORY_HEAD, justifyContent: "space-between", background: C.wash }}>
        <div style={{ display: "flex", flexDirection: "column", justifyContent: "center", width: headWidth + 64, padding: "0 32px" }}>
          <Label text="Dynasty startup mock draft" size={22} color={C.lamp} />
          <Lines fitted={name} style={{ ...OG_DISPLAY_STYLE, width: headWidth, margin: "10px 0", lineHeight: 0.98 }} />
          <Mono text={`${card.teams} teams, ${card.rounds} rounds`} size={24} color={C.muted} />
          <Mono text={card.formatName} size={monoSize(card.formatName, headWidth, 24, 16)} color={C.muted} />
        </div>
        <GradePanel card={card} size={STORY_GRADE} />
      </div>
      <PlayerCards card={card} images={images} count={3} size={STORY_PLAYER} />
      {charted && (
        <StorySection label="Value by pick" height={STORY_HEADING + chartHeight}>
          <StoryValue card={card} height={chartHeight} />
        </StorySection>
      )}
      <StorySection label="Starting lineup" height={STORY_HEADING + rowHeight * rows}>
        {card.starters.slice(0, shown).map((spot, index) => (
          <StoryRow key={index} spot={spot} images={images} height={rowHeight} />
        ))}
        {hidden > 0 && (
          <div style={{ display: "flex", alignItems: "center", height: rowHeight, fontSize: 24, color: C.muted }}>
            {`and ${hidden} more starters`}
          </div>
        )}
      </StorySection>
      {awards.length > 0 && (
        <StorySection
          label={awards.length > MAX_ITEMS ? `Awards, and ${awards.length - MAX_ITEMS} more` : "Awards"}
          height={STORY_HEADING + itemHeight * awardRows}>
          {awards.slice(0, MAX_ITEMS).map((award) => (
            <StoryItem
              key={award.title}
              title={award.title}
              line={award.metric ?? award.category}
              height={itemHeight}
            />
          ))}
        </StorySection>
      )}
      {listsSteals && (
        <StorySection
          label={
            steals.length === 0
              ? "Steals"
              : steals.length > MAX_ITEMS
                ? `More steals, and ${steals.length - MAX_ITEMS} not shown`
                : "More steals"
          }
          height={STORY_HEADING + itemHeight * stealRows}
        >
          {steals.length === 0 ? (
            <div style={{ display: "flex", alignItems: "center", height: itemHeight, fontSize: 24, color: C.muted }}>
              {card.steals === null ? STEALS_UNKNOWN : NO_STEALS}
            </div>
          ) : (
            steals.slice(0, MAX_ITEMS).map((steal) => (
              <StoryItem
                key={steal.playerId}
                title={steal.name}
                line={`Pick ${steal.pick}, ${stealFacts(steal)}, ${timesShort(steal.times)} steal mark`}
                height={itemHeight}
                mono
              />
            ))
          )}
        </StorySection>
      )}
      <div
        style={{ display: "flex", flexDirection: "column", justifyContent: "flex-end", height: 72, borderTop: `1px solid ${C.rule}` }}
      >
        <Mono text={`Values from ${card.valueSourceName}`} size={22} color={C.muted} />
        <Mono text={`Run your own at ${TOOL_ADDRESS}`} size={24} />
      </div>
    </div>
  );
}
