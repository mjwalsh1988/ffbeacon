import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight, Trophy } from "lucide-react";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { formatEastern } from "@/lib/datetime";
import { DecisionValuesNotice } from "@/components/decision-values-notice";
import { loadDecisionValuesNames } from "@/lib/decision-values-names";
import { shareMetadata } from "@/lib/page-og";
import { shareDescription, shareImageAlt } from "@/lib/signal-check/share-metadata";
import type { PublicSharePayload, SideKey } from "@/lib/signal-check/types";
import { TradeMarginGraph } from "../../trade-margin-graph";
import { AssetAvatar } from "../../asset-avatar";
import { TurnOffLink } from "./turn-off-link";
import { hasNoPrice, notCountedNote } from "@/components/trade-builder/league-trade-assets";
import { ValueAdjustmentRow } from "@/components/value-adjustment-row";
import { PageBody } from "@/components/app-shell/page-body";
import { SetBreadcrumbLabel } from "@/components/app-shell/breadcrumb-label";

export const dynamic = "force-dynamic";

/**
 * Public Signal Check share page. Reads ONLY the public_payload of a PUBLIC
 * analysis, server-side via the service role. Private columns (user_id,
 * sleeper_context, raw/adjusted values, rule trace) are never queried or
 * rendered here.
 */
async function loadPayload(shareId: string): Promise<PublicSharePayload | null> {
  if (!shareId || shareId.length > 64) return null;
  const supabase = createAdminClient();
  const { data } = await supabase
    .from("signal_check_analyses")
    .select("public_payload, is_public")
    .eq("public_share_id", shareId)
    .maybeSingle();
  if (!data || !data.is_public || !data.public_payload) return null;
  return data.public_payload as unknown as PublicSharePayload;
}

/**
 * Whether the signed-in reader made this link. Asked through their own session,
 * where row level security returns only their rows.
 */
async function madeByViewer(shareId: string): Promise<boolean> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return false;
  const { data, error } = await supabase
    .from("signal_check_analyses")
    .select("id")
    .eq("public_share_id", shareId)
    .eq("user_id", user.id)
    .maybeSingle();
  if (error) console.error("[signal-check] share owner read failed", error.message);
  return Boolean(data);
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ shareId: string }>;
}): Promise<Metadata> {
  const { shareId } = await params;
  const payload = await loadPayload(shareId);
  if (!payload) {
    return { title: "Signal Check Trade Calculator", robots: { index: false } };
  }
  const title = `${payload.verdictLabel} | ${payload.featureLabel}`;
  const description = shareDescription(payload.explanation);
  return {
    title,
    description,
    robots: { index: false },
    ...shareMetadata({
      imagePath: `/api/og/signal-check/${shareId}`,
      title,
      description,
      path: `/tools/trade-calculator/v/${shareId}`,
      imageAlt: shareImageAlt(payload),
    }),
  };
}

function sideName(s: PublicSharePayload["sides"][number]): string {
  return s.teamLabel || `Side ${s.side.toUpperCase()}`;
}

export default async function SignalCheckSharePage({
  params,
}: {
  params: Promise<{ shareId: string }>;
}) {
  const { shareId } = await params;
  const payload = await loadPayload(shareId);
  if (!payload) notFound();
  const [decisionNames, own] = await Promise.all([loadDecisionValuesNames(), madeByViewer(shareId)]);

  const labelFor = (side: SideKey) =>
    payload.sides.find((s) => s.side === side)?.teamLabel || `Side ${side.toUpperCase()}`;

  // The readouts the verdict carries, as square tags in the band. Same three
  // readouts, same order, with the label folded into the tag text.
  const chips: string[] = [`Format: ${payload.formatDisplay}`];
  if (payload.tradeShapeLabel) {
    chips.push(`Trade shape: ${payload.tradeShapeLabel}`);
  }
  if (payload.confidenceLabel) {
    chips.push(`Confidence: ${payload.confidenceLabel}`);
  }

  return (
    <main id="main">
      {/* The last crumb names the verdict, the same words as the h1, rather
          than the share id. */}
      <SetBreadcrumbLabel value={payload.verdictLabel} />
      <PageBody>
        {/* The verdict, set large inside a band like the calculator's own result. */}
        <section aria-labelledby="share-verdict-title" className="band mt-6 p-6 sm:p-8">
          <p className="ss-kicker">{`${payload.featureLabel}, ${payload.resultLabel}`}</p>
          <h1
            id="share-verdict-title"
            className="ss-display mt-4 text-[clamp(48px,6vw,88px)]"
          >
            {payload.verdictLabel}
          </h1>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            {payload.marginPct !== null && (
              <span className="ss-tag">
                {payload.winnerSide ? "Value margin" : "Value spread"} {payload.marginPct}%
              </span>
            )}
            {chips.map((label, i) => (
              <span key={label} className={`ss-tag ${i === 0 ? "ss-tag-ink" : ""}`}>
                {label}
              </span>
            ))}
          </div>
        </section>

        <section aria-labelledby="verdict-detail">
          <div className="mt-8 max-w-3xl">
            <h2 id="verdict-detail" className="sr-only">
              Verdict detail
            </h2>

            {payload.marginPct !== null && (
              <TradeMarginGraph
                marginPct={payload.marginPct}
                winnerSide={payload.winnerSide}
                isNeutral={payload.winnerSide === null}
                sideALabel={labelFor("a")}
                sideBLabel={labelFor("b")}
                totalA={payload.sides.find((s) => s.side === "a")?.total ?? null}
                totalB={payload.sides.find((s) => s.side === "b")?.total ?? null}
              />
            )}

            <div className="mt-8">
              <p className="ss-kicker">What this means</p>
              <p className="mt-2 text-[17px] leading-relaxed text-ink">{payload.explanation}</p>
            </div>

            <div className="mt-8 grid grid-cols-1 gap-x-12 gap-y-12 sm:grid-cols-2">
              {payload.sides.map((s) => {
                const isWinner = payload.winnerSide === s.side;
                // Rows frozen before the flag was stored count as priced.
                const unpriced = s.assets.filter((a) => a.noValue).length;
                const sum = { total: s.total ?? 0, priced: s.assets.length - unpriced, unpriced };
                const note = s.total === null ? null : notCountedNote(sum);
                return (
                  <div key={s.side}>
                    <div className="flex items-baseline justify-between gap-3">
                      <h3 className="ss-display flex items-center gap-3 text-[22px] text-ink sm:text-[24px]">
                        {sideName(s)}
                        {isWinner && (
                          <span className="ss-tag ss-tag-ink inline-flex items-center gap-1">
                            <Trophy aria-hidden="true" className="h-3 w-3" />
                            Winner
                          </span>
                        )}
                      </h3>
                      {s.total !== null &&
                        (hasNoPrice(sum) ? (
                          <span className="text-sm text-ink-subtle">No market value</span>
                        ) : (
                          <span className="ss-fig text-base font-semibold text-ink">
                            {s.total.toLocaleString()}
                          </span>
                        ))}
                    </div>

                    <ul role="list" className="mt-4">
                      {s.assets.map((a, i) => {
                        const kind: "player" | "pick" =
                          a.kind ??
                          (a.detail?.toLowerCase().startsWith("draft pick") ? "pick" : "player");
                        return (
                          <li key={i} className="flex items-center gap-3 border-b border-line-soft py-2 last:border-b-0">
                            <AssetAvatar
                              kind={kind}
                              sleeperId={a.sleeperId ?? null}
                              round={a.round ?? null}
                              name={a.name}
                              size={36}
                              decorative
                            />
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-sm font-medium text-ink">
                                {a.name}
                              </span>
                              {a.detail && (
                                <span className="block truncate text-xs text-ink-subtle">{a.detail}</span>
                              )}
                            </span>
                            {(a.noValue || a.unpriced) && (
                              // No price (plan R-19): words, never a number.
                              <span className="shrink-0 text-xs text-ink-subtle">No market value</span>
                            )}
                          </li>
                        );
                      })}
                      {payload.adjustmentLabel && (
                        <ValueAdjustmentRow
                          label={payload.adjustmentLabel}
                          points={s.adjustment}
                          pct={s.adjustmentPct}
                        />
                      )}
                    </ul>
                    {note && <p className="mt-2 text-xs text-ink-subtle">{note}</p>}
                  </div>
                );
              })}
            </div>

            <DecisionValuesNotice {...decisionNames} className="mt-6" />

            <p className="mt-6 text-xs text-ink-subtle">
              {payload.valueSnapshotLabel ? `${payload.valueSnapshotLabel}. ` : ""}
              Created {formatEastern(payload.createdAtIso)}.
            </p>

            {own && <TurnOffLink shareId={shareId} />}

            <div className="mt-8">
              <Link
                href="/tools/trade-calculator"
                className="ss-btn"
              >
                Analyze your own trade in the Signal Check Trade Calculator
                <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
        </section>
      </PageBody>
    </main>
  );
}
