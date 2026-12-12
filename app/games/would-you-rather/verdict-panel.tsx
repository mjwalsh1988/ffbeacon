"use client";

/**
 * The Signal Check verdict, revealed.
 *
 * THE SAME GRADE, NOT A GAME VERSION OF IT. Everything here comes out of the
 * `BuilderView` the Signal Check pipeline produced for this trade: the verdict
 * sentence, the value margin, the trade shape, the confidence, the per-asset
 * prices and the plain-language read. It is what a reader would get typing the
 * same trade into /tools/trade-calculator in the same format, which is the whole
 * point of showing it after the vote rather than a softened version of it.
 *
 * THE SIDES ARE NAMED Team A AND Team B, and there is no link back to the
 * league. The trade is real and its league is named, but the two managers stay
 * anonymous, so nothing on this card leads anywhere that would name them.
 *
 * Raw point totals are shown only when Signal Check itself is configured to
 * show them. When they are hidden the per-side share is recovered from the
 * margin, so the bar still means something without publishing the scale.
 */

import { NO_VERDICT_REASON } from "@/lib/trade-grading/partial";
import { Scale, ScrollText, Sparkles, Trophy } from "lucide-react";
import { PlayerHeadshot } from "@/components/player-headshot";
import { ValueAdjustmentRow } from "@/components/value-adjustment-row";
import type { BuilderView } from "@/lib/signal-check/builder-view";
import type { WyrAsset, WyrSide } from "@/lib/would-you-rather/types";
import { SIDE_LABEL } from "./trade-board";

const ORDINALS: Record<number, string> = { 1: "1st", 2: "2nd", 3: "3rd", 4: "4th", 5: "5th" };

export function VerdictPanel({
  view,
  yourSide,
  assetsBySide,
  notes,
}: {
  view: BuilderView;
  yourSide: WyrSide;
  /** The board's own assets, for the headshots. Aligned by index to view.sides. */
  assetsBySide: Record<WyrSide, WyrAsset[]>;
  notes: string[];
}) {
  const gotItRight = !view.isNeutral && view.winnerSide === yourSide;

  return (
    <div className="space-y-5">
      {/* Did the reader agree with the model? Said in words first, because it
          is the first thing anyone wants after a vote, and because a color on
          the card would not say it at all. */}
      <p className="border-t-[3px] border-line pt-3 text-base font-bold leading-relaxed text-ink">
        {view.isNeutral
          ? `Signal Check calls this one close enough to be a coin flip, at ${view.marginPct}% apart. You picked ${SIDE_LABEL[yourSide]}.`
          : gotItRight
            ? `You and Signal Check agree. ${SIDE_LABEL[view.winnerSide === "a" ? "a" : "b"]} comes out ahead on value.`
            : `Signal Check sees it the other way. You picked ${SIDE_LABEL[yourSide]}; the values favor ${SIDE_LABEL[view.winnerSide === "a" ? "a" : "b"]}.`}
      </p>

      {/* Verdict hero: the margin at poster size on a band. */}
      <div className="band px-5 py-6 sm:px-8">
        <p className="ss-kicker flex items-center gap-1.5">
          <Scale aria-hidden="true" className="h-3.5 w-3.5" />
          {view.resultLabel}
        </p>
        <div className="mt-3 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <h3 className="ss-display max-w-xl text-[clamp(32px,5vw,56px)] text-ink">
            {view.verdictLabel}
          </h3>
          <div className="shrink-0 sm:text-right">
            <p className="ss-display ss-fig text-[clamp(48px,6vw,88px)] text-ink">
              {view.marginPct}%
            </p>
            <p className="ss-label text-ink-muted">
              {view.isNeutral ? "value spread" : "value margin"}
            </p>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <Chip label="Format" value={view.formatDisplay} />
          {view.tradeShapeLabel && <Chip label="Trade shape" value={view.tradeShapeLabel} />}
          {view.confidenceLabel && view.confidenceLevel && (
            <ConfidenceChip label={view.confidenceLabel} level={view.confidenceLevel} />
          )}
        </div>
      </div>

      <ValueBalance view={view} />

      {/* Per-side prices. */}
      <div className="grid grid-cols-1 gap-8 sm:grid-cols-2 sm:gap-12">
        {view.sides.map((side) => {
          const key = side.side as WyrSide;
          const isWinner = view.winnerSide === key;
          const assets = assetsBySide[key] ?? [];
          return (
            <section
              key={key}
              aria-labelledby={`wyr-verdict-side-${key}`}
              className="border-t-[3px] border-line pt-3.5"
            >
              <div className="flex items-baseline justify-between gap-2">
                <h4
                  id={`wyr-verdict-side-${key}`}
                  className="ss-display flex min-w-0 flex-wrap items-center gap-2 text-[clamp(24px,3vw,32px)] text-ink"
                >
                  <span className="truncate">{side.teamLabel || SIDE_LABEL[key]}</span>
                  {isWinner && (
                    <span className="ss-tag ss-tag-lamp inline-flex shrink-0 items-center gap-1">
                      <Trophy aria-hidden="true" className="h-3 w-3" />
                      Wins
                    </span>
                  )}
                </h4>
                {side.total !== null && (
                  <span className="ss-fig shrink-0 text-base font-bold text-ink-muted">
                    {side.total.toLocaleString()}
                  </span>
                )}
              </div>

              <p className="ss-label mt-3 text-ink-muted">
                Receives
              </p>
              <ul role="list" className="mt-2 space-y-2">
                {side.assets.map((asset, index) => {
                  const board = assets[index];
                  return (
                    <li key={`${key}-${index}`} className="flex items-center gap-2.5">
                      <AssetGlyph asset={board ?? null} name={asset.name} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-base font-bold text-ink">
                          {asset.name}
                        </span>
                        {asset.detail && (
                          <span className="block truncate text-sm text-ink-muted">
                            {asset.detail}
                          </span>
                        )}
                      </span>
                      {asset.noValue ? (
                        // Words, never a zero or a red flag (plan IDP-126).
                        <span className="shrink-0 text-sm text-ink-muted">No market value</span>
                      ) : (
                        asset.value !== null && (
                          <span className="ss-fig shrink-0 text-sm font-semibold text-ink-muted">
                            {asset.value.toLocaleString()}
                          </span>
                        )
                      )}
                    </li>
                  );
                })}
                {/* The consolidation credit is inside the verdict above, so it
                    has to be visible here or the rows do not add up to the
                    total printed beside them. */}
                {view.adjustmentLabel && (
                  <ValueAdjustmentRow
                    label={view.adjustmentLabel}
                    points={side.adjustment}
                    pct={side.adjustmentPct}
                    size={32}
                  />
                )}
                {side.assets.length === 0 && (
                  <li className="text-sm italic text-ink-muted">Nothing of value received.</li>
                )}
              </ul>
            </section>
          );
        })}
      </div>

      <div className="grid grid-cols-1 gap-8 sm:grid-cols-2 sm:gap-12">
        <ExplainerCard icon={ScrollText} title="The read">
          {view.explanation}
        </ExplainerCard>
        <ExplainerCard icon={Sparkles} title="How close">
          {closenessTip(view)}
        </ExplainerCard>
      </div>

      {notes.length > 0 && (
        <ul role="list" className="space-y-1.5">
          {notes.map((note) => (
            <li key={note} className="text-sm leading-relaxed text-ink-muted">
              {note}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function closenessTip(view: BuilderView): string {
  if (view.graded === false) return NO_VERDICT_REASON;
  if (view.isNeutral) {
    return "This one is close. When the values are this even, the team's own needs usually matter more than the raw numbers.";
  }
  if (view.isBlowout) {
    return "This is a lopsided trade by value. One side is getting a lot more than the other.";
  }
  return "One side comes out ahead, but the gap is not huge. Team needs could still tip it.";
}

function AssetGlyph({ asset, name }: { asset: WyrAsset | null; name: string }) {
  if (asset?.kind === "pick" || (!asset && name.match(/\d{4}\s/))) {
    return (
      <span
        aria-hidden="true"
        className="inline-flex h-8 w-8 shrink-0 items-center justify-center border-2 border-line bg-wash text-ink"
      >
        <span className="ss-fig text-[10px] font-semibold leading-none">
          {asset?.round ? (ORDINALS[asset.round] ?? `R${asset.round}`) : "PICK"}
        </span>
      </span>
    );
  }
  return (
    <span aria-hidden="true" className="inline-flex shrink-0">
      <PlayerHeadshot sleeperId={asset?.sleeperId ?? null} name="" size={32} />
    </span>
  );
}

function Chip({ label, value }: { label: string; value: string }) {
  return (
    <span className="ss-tag inline-flex items-center gap-1.5">
      <span className="text-ink-muted">{label}:</span>
      <span className="text-ink">{value}</span>
    </span>
  );
}

function ConfidenceChip({ label, level }: { label: string; level: string }) {
  const filled = level === "high" ? 3 : level === "medium" ? 2 : 1;
  // Flat ink bars; the label beside them says the level in words.
  const color = "bg-ink";
  return (
    // No aria-label: ARIA does not guarantee a name on a generic element is
    // exposed, and where it is, the children can be pruned in its favor. The
    // visible children already say "Confidence: Medium confidence".
    <span className="ss-tag inline-flex items-center gap-1.5">
      <span className="text-ink-muted">Confidence:</span>
      <span className="text-ink">{label}</span>
      <span aria-hidden="true" className="flex items-center gap-0.5">
        {[0, 1, 2].map((i) => (
          <span key={i} className={`h-2.5 w-1 ${i < filled ? color : "border border-line"}`} />
        ))}
      </span>
    </span>
  );
}

function ExplainerCard({
  icon: Icon,
  title,
  children,
}: {
  icon: typeof ScrollText;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="border-t-[3px] border-line pt-3.5">
      <p className="flex items-center gap-2 text-base font-bold text-ink">
        <Icon aria-hidden="true" className="h-4 w-4" />
        {title}
      </p>
      <p className="mt-2 text-base leading-relaxed text-ink-muted">{children}</p>
    </div>
  );
}

/**
 * The value split as one bar.
 *
 * When raw totals are hidden (Signal Check's own default), the share is
 * recovered from the margin: the winning side holds (1 + m) / 2 of the combined
 * value. When totals are present they are used directly, because they are the
 * more precise answer.
 */
function ValueBalance({ view }: { view: BuilderView }) {
  const totalA = view.sides.find((s) => s.side === "a")?.total ?? null;
  const totalB = view.sides.find((s) => s.side === "b")?.total ?? null;

  let shareA: number;
  if (totalA !== null && totalB !== null && totalA + totalB > 0) {
    shareA = (totalA / (totalA + totalB)) * 100;
  } else if (view.winnerSide === null) {
    // A NEUTRAL VERDICT HAS NO WINNING SIDE, and marginPct is still non-zero.
    // The old fallback tested `winnerSide === "a"`, so null fell to the else
    // branch and the bar showed Team B ahead every time, which was backwards
    // half the time and asserted a split the verdict explicitly declines to
    // make. Even is the only honest picture when raw totals are hidden.
    shareA = 50;
  } else {
    const m = view.marginPct / 100;
    const winnerShare = ((1 + m) / 2) * 100;
    shareA = view.winnerSide === "a" ? winnerShare : 100 - winnerShare;
  }
  const roundedA = Math.round(shareA);
  const roundedB = 100 - roundedA;

  return (
    <div>
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-base font-bold text-ink">
          {SIDE_LABEL.a} <span className="ss-fig">{roundedA}%</span>
        </p>
        <p className="text-base font-bold text-ink">
          {SIDE_LABEL.b} <span className="ss-fig">{roundedB}%</span>
        </p>
      </div>
      <div aria-hidden="true" className="ss-bar mt-1.5 flex overflow-hidden">
        <div className="ss-bar-fill shrink-0" style={{ width: `${roundedA}%` }} />
        <div className="h-full shrink-0 border-l-2 border-line bg-wash" style={{ width: `${roundedB}%` }} />
      </div>
    </div>
  );
}
