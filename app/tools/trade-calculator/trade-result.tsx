"use client";

import { missingValueNote } from "@/lib/signal-check/copy";
import { NO_VERDICT_REASON } from "@/lib/trade-grading/partial";
import { useEffect, useRef } from "react";
import { Check, Copy } from "lucide-react";
import type { BuilderView } from "@/lib/signal-check/builder-view";
import {
  BLENDED_PICKS_NOTE,
  ESTIMATED_PICKS_NOTE,
} from "@/lib/signal-check/copy";
import { READER_SIDE_ORDER, READER_SIDE_PHRASE } from "@/lib/signal-check/reader-sides";
import type { SideKey } from "@/lib/signal-check/types";
import { AssetAvatar } from "./asset-avatar";
import { TradeMarginGraph } from "./trade-margin-graph";
import { hasNoPrice, notCountedNote } from "@/components/trade-builder/league-trade-assets";
import { ValueAdjustmentRow } from "@/components/value-adjustment-row";

/** Per-asset headshot metadata, aligned by index to view.sides[side].assets. */
export interface ResultAssetMeta {
  kind: "player" | "pick";
  sleeperId: string | null;
  round?: number | null;
}

export type ResultAssetMetaBySide = Record<SideKey, ResultAssetMeta[]>;

function sideLabel(view: BuilderView, side: SideKey): string {
  const s = view.sides.find((x) => x.side === side);
  return s?.teamLabel || `Side ${side.toUpperCase()}`;
}

/** Plain-English read on how close the trade is. */
function closenessTip(view: BuilderView): string {
  if (view.graded === false) return NO_VERDICT_REASON;
  if (view.isNeutral) {
    return "This one is close. When the values are this even, your team's needs usually matter more than the raw numbers.";
  }
  if (view.isBlowout) {
    return "This is a lopsided trade by value. One side is getting a lot more than the other.";
  }
  return "One side comes out ahead, but the gap is not huge. Team needs could still tip the scales.";
}

/** Plain-English note about why this format changes the math. */
function formatTip(formatDisplay: string): string {
  const d = formatDisplay.toLowerCase();
  if (/super.?flex|sflex|2qb/.test(d)) {
    return "In Superflex leagues you can start an extra quarterback, so QBs carry more weight here.";
  }
  if (/tep|te premium|tight end premium/.test(d)) {
    return "This is a tight end premium format, so tight ends are worth more than usual.";
  }
  if (/dynasty|keeper/.test(d)) {
    return "In dynasty leagues, long-term value and draft picks matter, not just this season.";
  }
  return "This is a redraft format, so only this season counts. Proven win-now players carry the most value.";
}

export function TradeResult({
  view,
  shareUrl,
  copied,
  onCopy,
  assetMeta,
  readerSides = false,
}: {
  view: BuilderView;
  shareUrl: string | null;
  copied: boolean;
  onCopy: () => void;
  assetMeta?: ResultAssetMetaBySide;
  /** Pass with a view from toReaderView, whose sides are what the reader sends
   *  and receives, not two parties to the trade. */
  readerSides?: boolean;
}) {
  const totalA = view.sides.find((s) => s.side === "a")?.total ?? null;
  const totalB = view.sides.find((s) => s.side === "b")?.total ?? null;

  // When a share link is created, the input is far below the result, so move
  // focus to it (which scrolls it into view and pre-selects it for copying).
  const shareInputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (shareUrl) {
      shareInputRef.current?.focus();
      shareInputRef.current?.select();
    }
  }, [shareUrl]);

  return (
    <div className="ss-stack">
      <ResultHero view={view}>
        {/* No verdict, no margin: a 0% bar would read as an even trade. */}
        {view.graded !== false && (
          <TradeMarginGraph
            marginPct={view.marginPct}
            winnerSide={view.winnerSide}
            isNeutral={view.isNeutral}
            sideALabel={sideLabel(view, "a")}
            sideBLabel={sideLabel(view, "b")}
            totalA={totalA}
            totalB={totalB}
            order={readerSides ? READER_SIDE_ORDER : undefined}
            spokenNames={readerSides ? READER_SIDE_PHRASE : undefined}
          />
        )}
        {shareUrl && (
          <div className="mt-6 max-w-[720px]">
            <label htmlFor="sc-share-url" className="ss-field-label">
              Share this verdict
            </label>
            <p className="mb-3 text-xs">
              Send this link to your league. Anyone who opens it sees the trade summary, with the
              team names or usernames on an imported trade.
            </p>
            <div className="flex gap-3">
              <input
                ref={shareInputRef}
                id="sc-share-url"
                type="text"
                readOnly
                value={shareUrl}
                onFocus={(e) => e.currentTarget.select()}
                className="ss-field"
              />
              <button
                type="button"
                onClick={onCopy}
                aria-label="Copy share link"
                className="ss-btn ss-btn-outline inline-flex w-11 shrink-0 items-center justify-center px-0"
              >
                {copied ? (
                  <Check aria-hidden="true" className="h-4 w-4" />
                ) : (
                  <Copy aria-hidden="true" className="h-4 w-4" />
                )}
              </button>
            </div>
            <p aria-live="polite" className="mt-1 text-xs">
              {copied ? "Link copied to clipboard." : ""}
            </p>
          </div>
        )}
      </ResultHero>

      {/* Per-side breakdown */}
      <div className="grid grid-cols-1 gap-x-12 gap-y-12 sm:grid-cols-2">
        {view.sides.map((s) => {
          const meta = assetMeta?.[s.side];
          const isWinner = view.winnerSide === s.side;
          const unpriced = s.assets.filter((a) => a.noValue).length;
          const sum = { total: s.total ?? 0, priced: s.assets.length - unpriced, unpriced };
          const note = s.total === null ? null : notCountedNote(sum);
          return (
            <div key={s.side}>
              <div className="flex items-baseline justify-between gap-3">
                <h3 className="ss-display text-[22px] sm:text-[24px]">
                  {sideLabel(view, s.side)}
                  {/* "Winner" beside "You send" would tell a reader who is
                      giving up more that they won. */}
                  {isWinner && (
                    <>
                      {" "}
                      <span className="ss-tag ml-3 align-middle">
                        {readerSides ? "Worth more" : "Winner"}
                      </span>
                    </>
                  )}
                </h3>
                {s.total !== null &&
                  (hasNoPrice(sum) ? (
                    <span className="text-sm text-ink-muted">No market value</span>
                  ) : (
                    <span className="ss-fig text-[17px] font-semibold">{s.total.toLocaleString()}</span>
                  ))}
              </div>

              <ul role="list" className="mt-4">
                {s.assets.map((a, i) => {
                  const m = meta?.[i];
                  const kind: "player" | "pick" =
                    m?.kind ??
                    (a.detail?.toLowerCase().startsWith("draft pick") ? "pick" : "player");
                  return (
                    <li key={i} className="flex min-h-11 items-center gap-3 border-b border-line-soft py-2 last:border-b-0">
                      <AssetAvatar
                        kind={kind}
                        sleeperId={m?.sleeperId ?? null}
                        round={m?.round ?? null}
                        name={a.name}
                        size={36}
                        decorative
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-bold text-ink">{a.name}</span>
                        {a.detail && (
                          <span className="block truncate text-xs text-ink-muted">{a.detail}</span>
                        )}
                      </span>
                      {a.noValue ? (
                        // Words, never a zero or a red flag (plan IDP-126).
                        <span className="shrink-0 text-xs text-ink-muted">No market value</span>
                      ) : (
                        a.value !== null && (
                          <span className="ss-fig shrink-0 text-sm font-semibold text-ink">
                            {a.value.toLocaleString()}
                          </span>
                        )
                      )}
                    </li>
                  );
                })}
                {view.adjustmentLabel && (
                  <ValueAdjustmentRow
                    label={view.adjustmentLabel}
                    points={s.adjustment}
                    pct={s.adjustmentPct}
                  />
                )}
              </ul>
              {note && <p className="mt-2 text-xs text-ink-muted">{note}</p>}
            </div>
          );
        })}
      </div>

      {/* Plain-English explainers */}
      <div className="grid grid-cols-1 gap-x-12 sm:grid-cols-2">
        <ExplainerCard title="What this means">{view.explanation}</ExplainerCard>
        <ExplainerCard title="How close is it">{closenessTip(view)}</ExplainerCard>
        <ExplainerCard title="Why format matters">{formatTip(view.formatDisplay)}</ExplainerCard>
        {(view.hasMissingValues || view.hasBlendedPicks || view.hasEstimatedPicks) && (
          <ExplainerCard title="Good to know">
            {missingValueNote(view) ? `${missingValueNote(view)} ` : ""}
            {view.hasEstimatedPicks ? `${ESTIMATED_PICKS_NOTE} ` : ""}
            {view.hasBlendedPicks ? BLENDED_PICKS_NOTE : ""}
          </ExplainerCard>
        )}
      </div>
    </div>
  );
}

function stampWord(view: BuilderView): string {
  return view.verdictLabel;
}

/** The verdict band: tilted stamp, the verdict at poster size, then the children. */
function ResultHero({ view, children }: { view: BuilderView; children?: React.ReactNode }) {
  return (
    <>
      <section className="band flex flex-wrap items-center gap-x-12 gap-y-6 p-6 sm:p-8">
        <div className="px-3 py-2">
          <span className="ss-stamp ss-stamp-lg ss-stamp-accent">
            {view.resultLabel}
          </span>
        </div>
        <div className="min-w-0 flex-[999_1_420px]">
          <h2 className="ss-display text-[clamp(48px,6vw,88px)]">{stampWord(view)}</h2>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            {/* No verdict, no margin (plan R-19): a 0% would read as an even trade. */}
            {view.graded !== false && (
              <span className="ss-tag">
                {view.isNeutral ? "Value spread" : "Value margin"} {view.marginPct}%
              </span>
            )}
            <Chip label="Format" value={view.formatDisplay} />
            {view.tradeShapeLabel && <Chip label="Trade shape" value={view.tradeShapeLabel} />}
            {view.confidenceLabel && view.confidenceLevel && (
              <Chip label="Confidence" value={view.confidenceLabel} />
            )}
          </div>
        </div>
      </section>
      <div>{children}</div>
    </>
  );
}

function Chip({ label, value }: { label: string; value: string }) {
  return (
    <span className="ss-tag">
      {label}: {value}
    </span>
  );
}

function ExplainerCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="border-t border-line-soft py-4">
      <p className="text-sm font-bold text-ink">{title}</p>
      <p className="mt-1 text-sm leading-relaxed text-ink-muted">{children}</p>
    </div>
  );
}
