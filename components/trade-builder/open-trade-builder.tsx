"use client";

import { useEffect, useMemo, useRef, useState, useTransition, type ComponentProps } from "react";
import type { Route } from "next";
import { useRouter } from "next/navigation";
import { RotateCcw, Scale } from "lucide-react";
import { runSignalCheck } from "@/app/tools/trade-calculator/actions";
import {
  AssetAutocomplete,
  type SearchResult,
} from "@/app/tools/trade-calculator/asset-autocomplete";
import { LeagueFormatSelector } from "@/app/tools/trade-calculator/league-format-selector";
import type { SignalCheckBuilder } from "@/app/tools/trade-calculator/signal-check-builder";
import {
  TradeResult,
  type ResultAssetMetaBySide,
} from "@/app/tools/trade-calculator/trade-result";
import { tradeReviewHref } from "@/components/commerce/review-href";
import { TradeReviewOffer } from "@/components/commerce/trade-review-offer";
import { PositionChip } from "@/components/position-chip";
import { currentSection, trackEvent } from "@/lib/analytics";
import type { BuilderView } from "@/lib/signal-check/builder-view";
import type { AnalysisInput, SideKey } from "@/lib/signal-check/types";
import { AssetRow } from "./asset-row";
import { useDecisionValuesSuffix } from "@/components/decision-values-announcement";
import { BuilderLiveRegion } from "./builder-live-region";
import { OpenResultEmpty } from "./open-result-empty";
import { OpenResultLoading } from "./open-result-loading";
import { hasNoPrice, notCountedNote } from "./league-trade-assets";
import { fromResult, toAssetMeta, toInput, type SelectedAsset } from "./open-trade-assets";
import { ResultFrame } from "./result-frame";
import { resultSentence } from "./result-sentence";
import { RunBar } from "./run-bar";
import { SideGroup } from "./side-group";
import { useFocusAfterRemove } from "./use-focus-after-remove";

/**
 * The trade builder with no league behind it: any player, any pick, priced for
 * a format the reader chooses. It behaves as SignalCheckBuilder does, held to
 * that by describeOpenBuilder in app/tools/trade-calculator, which names each
 * approved accessibility difference.
 */
export function OpenTradeBuilder({
  formats,
  minLength,
  initialFormatSlug = "",
  initialFormatFromHeader = false,
  toolbarLeading,
  signedIn = false,
  reviewOffer = null,
}: ComponentProps<typeof SignalCheckBuilder>) {
  const noticeSuffix = useDecisionValuesSuffix();
  // Format drives every value, so it is never guessed. It starts on whatever
  // the page resolved from the reader's own header preference.
  const [formatSlug, setFormatSlug] = useState(initialFormatSlug);
  // Whether the selection is still the preselected one, so the selector can
  // explain where it came from. Cleared when the reader picks for themselves.
  const [preselected, setPreselected] = useState(initialFormatFromHeader);
  // The format list stays collapsed behind the chip unless nothing is selected
  // yet, in which case the choice is the first thing to make.
  const [formatOpen, setFormatOpen] = useState(initialFormatSlug === "");
  const [sides, setSides] = useState<Record<SideKey, SelectedAsset[]>>({ a: [], b: [] });
  const [result, setResult] = useState<BuilderView | null>(null);
  const [resultMeta, setResultMeta] = useState<ResultAssetMetaBySide | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  // The saved row behind the result, public or private. The Trade Review orders
  // on it, so a reader who already made a share link does not save twice.
  const [shareId, setShareId] = useState<string | null>(null);
  /** Counts fresh runs, so the offer above the result remounts per result. */
  const [runCount, setRunCount] = useState(0);
  const [notice, setNotice] = useState("");
  const [isPending, startTransition] = useTransition();
  const [orderPending, startOrder] = useTransition();
  const [copied, setCopied] = useState(false);
  const router = useRouter();
  const resultRef = useRef<HTMLDivElement>(null);
  // Monotonic counter for unique per-instance asset ids (React keys + removal).
  const instanceCounter = useRef(0);
  const focusAfterRemove = useFocusAfterRemove(sides.a, sides.b);
  // The run button is disabled while a check runs, which drops its focus.
  // A check that fails has no result to move to, so focus goes back to it.
  const checkFailed = useRef(false);
  useEffect(() => {
    if (isPending || !checkFailed.current) return;
    checkFailed.current = false;
    const current = document.activeElement;
    if (current && current !== document.body) return;
    document.querySelectorAll<HTMLElement>('[aria-describedby="run-bar-hint"]')[0]?.focus();
  }, [isPending, error]);

  const activeFormat = useMemo(
    () => formats.find((f) => f.slug === formatSlug),
    [formats, formatSlug],
  );
  const allowsPicks = activeFormat?.allowsPicks ?? false;
  const hasFormat = formatSlug !== "";
  const assetCount = sides.a.length + sides.b.length;
  const canRun = hasFormat && sides.a.length > 0 && sides.b.length > 0;

  // A live region stays silent when its text does not change, so a repeat is
  // cleared first and written back. A newer message in between wins.
  function announce(message: string) {
    if (message !== notice) {
      setNotice(message);
      return;
    }
    setNotice("");
    setTimeout(() => setNotice((current) => current || message), 100);
  }

  // Leaves the error alert alone: only Clear all or a new run clears it.
  function resetResult() {
    setResult(null);
    setResultMeta(null);
    setShareUrl(null);
    setShareId(null);
  }

  function changeFormat(next: string) {
    const nextFormat = formats.find((f) => f.slug === next);
    setFormatSlug(next);
    setPreselected(false);
    resetResult();
    if (!nextFormat) return;
    // Picks are dynasty-only: drop any picks when moving to a redraft format.
    // Counted before the update, which React runs later.
    const removed = nextFormat.allowsPicks
      ? 0
      : [...sides.a, ...sides.b].filter((a) => a.kind === "pick").length;
    if (removed > 0) {
      setSides((prev) => ({
        a: prev.a.filter((a) => a.kind !== "pick"),
        b: prev.b.filter((a) => a.kind !== "pick"),
      }));
    }
    // The list collapses back behind the chip on selection, so say what the
    // chip now reads.
    setNotice(
      removed > 0
        ? `Format set to ${nextFormat.display}. Removed ${removed} draft pick${removed === 1 ? "" : "s"} not valid in a redraft format.`
        : `Format set to ${nextFormat.display}.`,
    );
  }

  function addAsset(side: SideKey, r: SearchResult) {
    const base = fromResult(r);
    const id = `inst-${instanceCounter.current++}`;
    // Runs before the duplicate check, so a refused duplicate clears it too.
    resetResult();
    setSides((prev) => {
      // Players can appear only once across the entire trade. Draft picks have
      // no cap: the same pick may be added to either side any number of times.
      if (base.kind === "player" && [...prev.a, ...prev.b].some((a) => a.key === base.key)) {
        announce(`${base.name} is already in this trade.`);
        return prev;
      }
      // A repeated pick would otherwise repeat the message, which is silent.
      const letter = side.toUpperCase();
      const copies = prev[side].filter((a) => a.key === base.key).length + 1;
      setNotice(
        `${base.name} added to Side ${letter}.${copies > 1 ? ` Side ${letter} now has ${copies} of this pick.` : ""}`,
      );
      return { ...prev, [side]: [...prev[side], { ...base, id }] };
    });
  }

  function removeAsset(side: SideKey, id: string) {
    focusAfterRemove(
      `side-${side}-heading`,
      sides[side].findIndex((a) => a.id === id),
    );
    resetResult();
    setSides((prev) => {
      const removed = prev[side].find((a) => a.id === id);
      if (removed) announce(`${removed.name} removed from Side ${side.toUpperCase()}.`);
      return { ...prev, [side]: prev[side].filter((a) => a.id !== id) };
    });
  }

  function clearAll() {
    resetResult();
    setSides({ a: [], b: [] });
    setError(null);
    setNotice("Trade cleared.");
    focusAfterRemove("side-a-heading", 0);
  }

  function buildInput(): AnalysisInput {
    return {
      formatSlug,
      sides: { a: sides.a.map(toInput), b: sides.b.map(toInput) },
    };
  }

  function analyze(save: boolean) {
    setError(null);
    const snapshot = toAssetMeta(sides);
    startTransition(async () => {
      const res = await runSignalCheck(
        buildInput(),
        save ? { save: true, makePublic: true } : undefined,
      );
      if (res.ok) {
        // A share-link request re-runs the check the reader already ran, so
        // only the first run counts as a use.
        if (!save) {
          trackEvent("tool_use", { tool: "signal_check" });
          setRunCount((n) => n + 1);
        }
        setResult(res.view);
        setResultMeta(snapshot);
        if (save) {
          setShareUrl(res.shareUrl);
          setShareId(res.shareId);
          // TradeResult moves focus to the share input when the link appears,
          // so don't pull it back to the top of the result.
        } else {
          // Move focus to the result for screen-reader users.
          requestAnimationFrame(() => resultRef.current?.focus());
        }
      } else {
        checkFailed.current = true;
        setError(res.error);
        resetResult();
      }
    });
  }

  /**
   * The Trade Review orders on a SAVED result, so the checkout reads the trade
   * from the row and never from the browser. A reader who already made a share
   * link goes straight there. Otherwise the trade is saved now: privately for a
   * member, publicly for a guest (a private row with no owner is a row nobody
   * can ever open), and the public link is shown as well, since it is one.
   */
  function orderReview() {
    if (orderPending) return;
    if (shareId) {
      router.push(tradeReviewHref(shareId) as Route);
      return;
    }
    setError(null);
    startOrder(async () => {
      const res = await runSignalCheck(buildInput(), { save: true, makePublic: !signedIn });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      if (!res.shareId) {
        setError("We could not save this trade for review right now.");
        return;
      }
      setShareId(res.shareId);
      if (!signedIn) setShareUrl(res.shareUrl);
      router.push(tradeReviewHref(res.shareId) as Route);
    });
  }

  async function copyShare() {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      trackEvent("share", { method: "copy_link", content_type: currentSection() });
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* clipboard unavailable; the input is selectable as a fallback */
    }
  }

  return (
    <div className="space-y-6">
      {/* Add, remove and format announcements. */}
      <BuilderLiveRegion message={notice} />

      <LeagueFormatSelector
        formats={formats}
        value={formatSlug}
        onChange={changeFormat}
        preselected={preselected}
        open={formatOpen}
        onOpenChange={setFormatOpen}
        leading={toolbarLeading}
      />

      <section aria-labelledby="build-step-heading">
        <div className="flex items-center gap-2">
          <h2 id="build-step-heading" className="sr-only">
            Build the trade
          </h2>
          {assetCount > 0 && (
            <button
              type="button"
              onClick={clearAll}
              className="ss-btn ss-btn-outline ss-btn-sm ml-auto min-h-11"
            >
              <RotateCcw aria-hidden="true" className="h-3.5 w-3.5" />
              Clear all
            </button>
          )}
        </div>

        <div className="mt-2 flex flex-col lg:flex-row">
          {(["a", "b"] as SideKey[]).map((side) => {
            const letter = side.toUpperCase();
            const name = `Side ${letter}`;
            const assets = sides[side];
            const sideView = result?.sides.find((x) => x.side === side);
            const total = sideView?.total ?? null;
            // Counted from the result, which says which assets had no price.
            const unpriced = sideView?.assets.filter((a) => a.noValue).length ?? 0;
            const sum = {
              total: total ?? 0,
              priced: (sideView?.assets.length ?? 0) - unpriced,
              unpriced,
            };
            const noPrice = hasNoPrice(sum);
            const note = total === null ? null : notCountedNote(sum);
            return (
              <SideGroup
                key={side}
                headingId={`side-${side}-heading`}
                heading={name}
                tone={side === "a" ? "ink" : "violet"}
                marker={letter}
                placement={side === "a" ? "first" : "second"}
                count={`${assets.length} ${assets.length === 1 ? "asset" : "assets"}`}
                controls={
                  <AssetAutocomplete
                    sideLabel={name}
                    formatSlug={formatSlug}
                    allowsPicks={allowsPicks}
                    minLength={minLength}
                    onSelect={(r) => addAsset(side, r)}
                  />
                }
                listLabel={`Assets on ${name}`}
                emptyText={
                  allowsPicks
                    ? "Add players or draft picks to this side."
                    : "Add players to this side."
                }
                isEmpty={assets.length === 0}
                total={
                  total === null
                    ? null
                    : {
                        label: `${name} total`,
                        value: noPrice ? "No market value" : total.toLocaleString(),
                        words: noPrice,
                      }
                }
                footer={note ? <p className="text-xs text-ink-muted">{note}</p> : undefined}
              >
                {assets.map((a, i) => (
                  <AssetRow
                    key={a.id}
                    leading={
                      a.kind === "player" ? (
                        <PositionChip position={a.position} />
                      ) : (
                        <span className="ss-tag shrink-0">PICK</span>
                      )
                    }
                    label={a.name}
                    detail={a.detail}
                    // An unpriced asset comes back with a placeholder 0, so it
                    // is named in words and no figure is printed.
                    value={
                      sideView?.assets[i]?.noValue
                        ? null
                        : (sideView?.assets[i]?.value?.toLocaleString() ?? null)
                    }
                    notes={
                      sideView?.assets[i]?.noValue ? [{ text: "No market value" }] : undefined
                    }
                    removeLabel={`Remove ${a.name} from ${name}`}
                    onRemove={() => removeAsset(side, a.id)}
                    removeGroup={`side-${side}-heading`}
                  />
                ))}
              </SideGroup>
            );
          })}
        </div>
      </section>

      <RunBar
        hintId="run-bar-hint"
        hint={
          canRun
            ? "Ready to check. We weigh both sides with FF Beacon Values for your format."
            : !hasFormat
              ? "Set your league format with the Format button above to run the check."
              : "Add at least one asset to each side to run the check."
        }
        action={{
          kind: "button",
          label: isPending ? "Checking..." : "Run Signal Check",
          icon: <Scale aria-hidden="true" className="h-4 w-4" />,
          onClick: () => analyze(false),
          disabled: isPending || !canRun,
          busy: isPending,
        }}
      >
        {result && !shareUrl && (
          <button
            type="button"
            onClick={() => {
              if (!isPending) analyze(true);
            }}
            aria-disabled={isPending || undefined}
            className="ss-btn ss-btn-outline w-full sm:w-auto"
          >
            Create share link
          </button>
        )}
      </RunBar>

      {error && (
        <p role="alert" className="border border-flare-ink p-4 text-sm font-bold text-flare-ink">
          {error}
        </p>
      )}

      {/* A short summary of the result, since focus moves to the full one. */}
      <BuilderLiveRegion
        message={
          isPending ? "Checking the trade." : result ? resultSentence(result) + noticeSuffix : ""
        }
      />

      <ResultFrame label="Signal Check result" ref={resultRef}>
        {isPending ? (
          <OpenResultLoading />
        ) : result ? (
          <div className="space-y-6">
            {/* The one paid thing on the page, above the verdict it offers to
                second-guess. Keyed on the run, so a fresh result counts a fresh view. */}
            {reviewOffer && (
              <TradeReviewOffer
                key={runCount}
                offer={reviewOffer}
                onOrder={orderReview}
                pending={orderPending}
              />
            )}
            <TradeResult
              view={result}
              shareUrl={shareUrl}
              copied={copied}
              onCopy={copyShare}
              assetMeta={resultMeta ?? undefined}
            />
          </div>
        ) : !error ? (
          <OpenResultEmpty canRun={canRun} />
        ) : null}
      </ResultFrame>
    </div>
  );
}
