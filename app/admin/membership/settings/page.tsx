import type { Metadata } from "next";
import Link from "next/link";
import { MembershipInvalidNotice } from "@/components/admin/membership-invalid-notice";
import { MembershipSettingsForm } from "@/components/admin/membership-settings-form";
import { requireAdmin } from "@/lib/admin-auth";
import { SettingsReadNotice } from "@/components/admin/settings-read-notice";
import { formatMoney } from "@/lib/commerce/constants";
import { loadAllProducts, MEMBERSHIP_FAMILY } from "@/lib/commerce/products";
import { readSettingsRow } from "@/lib/admin-settings-row";
import {
  DEFAULT_MEMBERSHIP_SETTINGS,
  membershipSettingsSchema,
} from "@/lib/membership/default-settings";
import { createAdminClient } from "@/lib/supabase/server";
import { buyerView } from "./buyer-view";
import { countSoldPeriods, soldPeriodsWarning } from "./date-change";
import { draftFromSettings, draftFromStored } from "./form-model";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Membership settings" };

export default async function MembershipSettingsPage() {
  await requireAdmin("/admin/membership/settings");
  const admin = createAdminClient();
  // The form is what gets saved back, so it is read fresh, never from the memo.
  const version = await readSettingsRow(admin, "membership_settings");
  // A failed read and an invalid row are different: nothing may be saved over
  // settings we could not read, and an invalid row is repaired in the form.
  const stored = version.ok ? version.stored : null;
  const parsed = membershipSettingsSchema.safeParse(stored ?? {});
  const settings = parsed.success ? parsed.data : DEFAULT_MEMBERSHIP_SETTINGS;
  const repair = parsed.success ? null : draftFromStored(stored);
  const [products, sold] = await Promise.all([
    loadAllProducts(admin),
    countSoldPeriods(admin, new Date()).catch((err) => {
      console.error("[membership] sold period count failed", err instanceof Error ? err.message : err);
      return null;
    }),
  ]);
  const plans = products.filter((p) => p.family === MEMBERSHIP_FAMILY && p.membership_plan);
  const season = plans.find((p) => p.membership_plan === "season");
  const reviews = products
    .filter((p) => p.family === "team-review")
    .map((p) => ({ slug: p.slug, name: p.name, onSale: p.is_active }));
  const today = buyerView(
    settings,
    season ? { priceCents: season.price_cents, onSale: season.is_active } : null,
    new Date(),
  );

  return (
    <div>
      <h1 className="ss-display text-[clamp(40px,5vw,64px)]">Membership settings</h1>
      <p className="mt-4 max-w-2xl text-sm text-ink-muted">
        How Beacon Plus is sold and when its features become paid. A save shows everywhere within a minute.
      </p>
      {!version.ok ? (
        <SettingsReadNotice kind="unread" />
      ) : (
        <>
          {repair && <MembershipInvalidNotice errors={repair.errors} />}
          <MembershipSettingsForm
            initial={repair ? repair.draft : draftFromSettings(settings)}
            initialErrors={repair?.errors}
            initialUpdatedAt={version.updatedAt}
            reviews={reviews}
            dateWarning={soldPeriodsWarning(sold)}
          />
        </>
      )}

      <section aria-labelledby="membership-prices" className="ss-rule-section mt-8 pt-4">
        <h2 id="membership-prices" className="ss-display text-[clamp(22px,2.5vw,28px)]">
          Prices
        </h2>
        <ul role="list" className="mt-3">
          {plans.map((plan) => (
            <li key={plan.id} className="ss-rule-row flex flex-wrap justify-between gap-x-4 py-2">
              <span className="font-bold text-ink">{plan.name}</span>
              <span className="font-mono tabular-nums text-ink">
                {formatMoney(plan.price_cents)}
                {plan.is_active ? "" : ", off sale"}
              </span>
            </li>
          ))}
        </ul>
        {plans.length === 0 && <p className="mt-3 text-sm text-ink">No membership products were found.</p>}
        <p className="mt-3 max-w-2xl text-sm text-ink-muted">
          A new price applies to new memberships. A card membership that is already renewing keeps the price it started
          with.
        </p>
        <Link href="/admin/orders/products" className="ss-btn ss-btn-outline ss-btn-sm mt-3">
          Change prices on the products page
        </Link>
      </section>

      {version.ok && !repair && (
        <section aria-labelledby="membership-today" className="ss-rule-section mt-8 pt-4">
          <h2 id="membership-today" className="ss-display text-[clamp(22px,2.5vw,28px)]">
            What a buyer sees today
          </h2>
          <p className="mt-2 text-sm text-ink-muted">
            From the saved settings, for someone who has no membership yet.
          </p>
          <dl className="mt-3">
            {today.map((line) => (
              <div key={line.label} className="ss-rule-row grid gap-x-4 py-2 sm:grid-cols-[16rem_1fr]">
                <dt className="font-bold text-ink">{line.label}</dt>
                <dd className="text-ink">{line.value}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}
    </div>
  );
}
