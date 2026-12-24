/**
 * /plus/checkout: pick a Beacon Plus plan, see the dates and pay. The order then
 * continues on the existing order page.
 */

import type { Metadata, Route } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { SetBreadcrumbLabel } from "@/components/app-shell/breadcrumb-label";
import { PageBody } from "@/components/app-shell/page-body";
import { PageMasthead } from "@/components/app-shell/page-masthead";
import { CheckoutForm } from "@/components/membership/checkout-form";
import { PLAN_LABEL } from "@/components/membership/checkout-copy";
import { suspendedRefusal } from "@/lib/account-tracking/reader-access";
import { getIsAdmin } from "@/lib/admin-auth";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { loadCheckout, PLANS } from "./load";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Beacon Plus checkout",
  description: "Pick your Beacon Plus plan, check your dates and pay.",
  robots: { index: false, follow: true },
};

const LINK = "inline-flex min-h-11 items-center font-semibold text-accent underline underline-offset-2";

function Refusal({
  message,
  links,
}: {
  message: string;
  links: { href: string; label: string }[];
}) {
  return (
    <>
      <PageMasthead eyebrow="Beacon Plus" title="Check your dates and pay" />
      <div className="mt-6 border-t border-line py-6">
        <p className="text-base text-ink">{message}</p>
        {links.length > 0 && (
          <ul className="mt-3">
            {links.map((link) => (
              <li key={link.href}>
                <Link href={link.href as Route} className={LINK}>
                  {link.label}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}

export default async function PlusCheckoutPage({
  searchParams,
}: {
  searchParams: Promise<{ plan?: string; pay?: string }>;
}) {
  const sp = await searchParams;
  const plan = PLANS.find((p) => p === sp.plan) ?? "monthly";
  const manual = sp.pay === "manual";

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    const back = `/plus/checkout?plan=${plan}${manual ? "&pay=manual" : ""}`;
    redirect(`/login?next=${encodeURIComponent(back)}` as Route);
  }

  const suspended = await suspendedRefusal();
  const state = suspended
    ? null
    : await loadCheckout(createAdminClient(), {
        userId: user.id,
        plan,
        isAdmin: await getIsAdmin(supabase),
      });

  return (
    <main id="main">
      <SetBreadcrumbLabel value="Checkout" />
      <PageBody>
        {state === null ? (
          <Refusal message={suspended as string} links={[]} />
        ) : !state.ok ? (
          <Refusal
            message={state.message}
            links={[
              ...(state.link ? [state.link] : []),
              ...state.others.map((p) => ({
                href: `/plus/checkout?plan=${p}`,
                label: `Look at ${PLAN_LABEL[p]}`,
              })),
            ]}
          />
        ) : (
          <CheckoutForm
            quotes={state.quotes}
            initialPlan={state.initialPlan}
            reviewPrices={state.reviewPrices}
            methods={state.methods}
            cardHeld={state.cardHeld}
            couponsEnabled={state.couponsEnabled}
            manualActivationHours={state.manualActivationHours}
            startManual={manual}
          />
        )}
      </PageBody>
    </main>
  );
}
