import type { Metadata } from "next";
import { requireAdmin } from "@/lib/admin-auth";
import { createAdminClient } from "@/lib/supabase/server";
import { getRecomputeStatus } from "@/lib/beacon-admin";
import { BeaconPageShell } from "@/components/admin/beacon-page-shell";
import { SettingField, type SettingRow } from "@/components/admin/setting-field";
import { AiModelField } from "@/components/admin/ai-model-field";

/** The recompute button on this page runs for as long as the nightly route may. */
export const maxDuration = 300;

export const metadata: Metadata = { title: "Settings" };
export const dynamic = "force-dynamic";

const GROUPS: Array<{ category: string; title: string; description: string }> = [
  { category: "factor", title: "How far signals can move a value", description: "After sources are blended, the performance and AI signals nudge each value up or down. These two numbers are the guardrail on how far that nudge can go, applied just before each position's value band is enforced." },
  { category: "staleness", title: "When to stop trusting a source", description: "If a source has not refreshed in this many days, we drop it from the blend until it updates again, so old data never quietly drags values around." },
  { category: "normalization", title: "Putting sources on one scale", description: "Every source uses its own numbering. These settings control how we rescale them all onto one common 0 to 10000 curve so they can be averaged fairly before blending." },
  { category: "calibration", title: "Calibrated normalization", description: "Only used by formats running the calibrated method above. Calibrated fits every source onto one stored consensus scale instead of rebuilding the scale from whoever showed up that night, so a source lengthening its list or going down for a day no longer moves the board. These settings control how that stored scale is built, how often it is replaced, and when a rebuild would move things far enough to be worth a look. The Calibration page shows what is live." },
  { category: "derivation", title: "Tight-end-premium boost", description: "Every TE-premium board (Redraft 1QB PPR TEP, Redraft PPR SF TEP, Dynasty PPR 1QB TEP, Dynasty PPR SF TEP) is a copy of its non-TEP counterpart with tight ends raised. Nothing else on the board moves. These settings control how big that per-TE boost can be and which tight ends qualify for it." },
  { category: "picks", title: "Draft pick values", description: "FF Beacon draft pick values start as a copy of KTC. This multiplier scales every FF Beacon pick value up or down at recompute time, leaving KTC and all other sources untouched. 1 means no change, 0.8 lowers every pick by 20 percent, 1.2 raises them by 20 percent. The change applies on the next recompute, not live." },
  { category: "ai", title: "AI signal", description: "An optional, tightly bounded per-player nudge from an Anthropic model, layered on top of the blended value. It is Off by default. To turn it on you need this master switch (AI signal enabled) set to On AND the ai_adjust weight enabled on the Signal weights page. The system prompt below is the exact text sent to the model on every call." },
];

export default async function BeaconSettingsPage() {
  await requireAdmin("/admin/beacon/settings");
  const admin = createAdminClient();
  const [{ data: settings }, recompute] = await Promise.all([
    admin.from("beacon_settings").select("key, value, value_type, category, label, description"),
    getRecomputeStatus(admin, Date.now()),
  ]);
  const rows = (settings ?? []) as SettingRow[];
  const byCategory = new Map<string, SettingRow[]>();
  for (const s of rows) {
    const arr = byCategory.get(s.category) ?? [];
    arr.push(s);
    byCategory.set(s.category, arr);
  }

  return (
    <BeaconPageShell
      title="Settings"
      description="The engine-wide knobs, grouped by what they affect. Each card explains in plain terms how changing that value shifts FF Beacon values. Changes are saved immediately and take effect on the next recompute."
      recompute={recompute}
    >
      <div className="space-y-10">
        {GROUPS.map((g) => {
          const items = byCategory.get(g.category);
          if (!items || items.length === 0) return null;
          return (
            <section key={g.category} aria-labelledby={`grp-${g.category}`}>
              <h3 id={`grp-${g.category}`} className="text-lg font-semibold tracking-tight text-ink">{g.title}</h3>
              <p className="mt-1 mb-4 text-sm text-ink-muted">{g.description}</p>
              <div className="grid gap-3 sm:grid-cols-2">
                {items.map((s) =>
                  s.key === "ai_model" ? (
                    <AiModelField key={s.key} setting={s} />
                  ) : (
                    <SettingField
                      key={s.key}
                      setting={s}
                      // The two methods the engine actually implements. p99
                      // scaling is the automatic per-source fallback for a thin
                      // slice (lib/beacon/normalize.ts), never a selectable mode,
                      // so it is not offered: a switch that did nothing.
                      // Switching this to calibrated moves EVERY format at once;
                      // to move one, use the canary list below instead.
                      options={
                        s.key === "normalization_method"
                          ? ["quantile_median", "calibrated"]
                          : undefined
                      }
                    />
                  ),
                )}
              </div>
            </section>
          );
        })}
      </div>
    </BeaconPageShell>
  );
}
