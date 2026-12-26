import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  confirmationText,
  DELETION_ERRORS,
  loadDeletionTarget,
  readDeletionRecord,
  type DeletionRecord,
  type DeletionTarget,
  type UnmatchedDonation,
} from "@/lib/account-deletion/delete-account";
import { ACCOUNT_ID_PATTERN } from "@/lib/account-tracking/record";
import { requireAdmin } from "@/lib/admin-auth";
import { formatEastern, formatEasternDate } from "@/lib/datetime";
import { formatUsd } from "@/lib/donate/amounts";
import { createAdminClient } from "@/lib/supabase/server";
import { DeleteAccountForm } from "./delete-account-form";

export const metadata: Metadata = { title: "Delete an account" };
export const dynamic = "force-dynamic";

const LINK = "inline-flex min-h-11 items-center underline underline-offset-4";

/** The reasons that are settled on the member's page. */
const RENEWAL_REASONS: string[] = [DELETION_ERRORS.renewal, DELETION_ERRORS.cancelPending];
/** The site keeps no donor, so a disputed donation is looked up at Stripe. */
const DONATION_REASONS: string[] = [
  DELETION_ERRORS.donationDispute,
  DELETION_ERRORS.donationUnread,
];

const describeDonation = (donation: UnmatchedDonation) =>
  `A donation of ${formatUsd(donation.amountCents)} made on ${formatEasternDate(donation.donatedAt)}${
    donation.disputedAt ? `, disputed on ${formatEasternDate(donation.disputedAt)}` : ""
  }.`;

const REMOVED = [
  "The account, its sign-in methods and its sign-in record",
  "Preferences, photo, bookmarks, ranking boards and saved drafts",
  "Game history, scores and votes",
  "Beacon Plus access, renewal record and Game Plan choices",
  "Any review we wrote, its files, and the Game Plan copy saved with the order",
  "Messages sent from the account, or from its confirmed email address",
  "Trades saved and never shared",
];

const KEPT = [
  "Orders and their history, without the account id",
  "Membership history, without the account id",
  "Trades shared by link, without the account id",
  "Synced Sleeper league data",
  "The customer record at Stripe, which only Stripe can remove",
  "A record of this deletion: when, by which admin, and the old account id",
];

/** An account that is already gone: when it went, and the last pass if it did not finish. */
function GoneAccount({ record }: { record: DeletionRecord }) {
  const finished = record.state === "finished";
  return (
    <section aria-labelledby="delete-gone" className="space-y-4">
      <h2 id="delete-gone" className="ss-display text-[28px] sm:text-[32px]">
        {finished ? "This account is deleted" : "Finish this deletion"}
      </h2>
      <dl className="space-y-2 text-sm">
        <div>
          <dt className="font-semibold text-ink-muted">Account id</dt>
          <dd className="break-all font-mono text-ink">{record.accountId}</dd>
        </div>
        <div>
          <dt className="font-semibold text-ink-muted">{finished ? "Finished" : "Started"}</dt>
          <dd className="text-ink">{formatEastern(record.finishedAt ?? record.startedAt)}</dd>
        </div>
        {!finished && (
          <div>
            <dt className="font-semibold text-ink-muted">Step that failed</dt>
            <dd className="text-ink">{record.failedStep ?? "Not recorded"}</dd>
          </div>
        )}
      </dl>
      {!finished && (
        <>
          <p className="max-w-3xl text-sm text-ink">
            The account is gone. The last check, for data written while it was being deleted, did
            not finish. This runs it again. It cannot look for messages by email address, because
            the address is no longer on file.
          </p>
          <DeleteAccountForm
            userId={record.accountId}
            confirmation={record.accountId}
            confirmWith="account id"
            finishing
          />
        </>
      )}
    </section>
  );
}

/** The confirmation page for one account. Nothing here deletes on load. */
export default async function DeleteAccountPage({
  params,
}: {
  params: Promise<{ user_id: string }>;
}) {
  const { user_id: raw } = await params;
  await requireAdmin("/admin/system/accounts");
  if (!ACCOUNT_ID_PATTERN.test(raw)) notFound();

  let target: DeletionTarget | null = null;
  let record: DeletionRecord | null = null;
  let failed = false;
  try {
    const admin = createAdminClient();
    target = await loadDeletionTarget(admin, raw);
    if (!target) record = await readDeletionRecord(admin, raw);
  } catch (err) {
    console.error("[admin/accounts] deletion page read failed", err);
    failed = true;
  }
  if (!failed && !target && !record) notFound();

  return (
    <div className="space-y-8">
      <div>
        <p className="ss-kicker">System Settings</p>
        <h1 className="ss-display mt-2 text-[clamp(40px,5vw,64px)]">Delete an account</h1>
        <Link href="/admin/system/accounts" className={LINK}>
          Back to accounts
        </Link>
      </div>

      {record ? (
        <GoneAccount record={record} />
      ) : !target ? (
        <p role="alert" className="text-sm text-signal-danger">
          The account could not be read. Reload the page to try again.
        </p>
      ) : (
        <>
          <section aria-labelledby="delete-who">
            <h2 id="delete-who" className="ss-display text-[28px] sm:text-[32px]">
              The account
            </h2>
            <dl className="mt-4 space-y-2 text-sm">
              <div>
                <dt className="font-semibold text-ink-muted">Email address</dt>
                <dd className="break-all text-ink">
                  {target.email
                    ? `${target.email}${target.confirmedEmail ? "" : " (not confirmed)"}`
                    : "No email address on file"}
                </dd>
              </div>
              <div>
                <dt className="font-semibold text-ink-muted">Account id</dt>
                <dd className="break-all font-mono text-ink">{target.userId}</dd>
              </div>
              <div>
                <dt className="font-semibold text-ink-muted">Signed up</dt>
                <dd className="text-ink">{formatEastern(target.createdAt)}</dd>
              </div>
            </dl>
          </section>

          <section aria-labelledby="delete-removed">
            <h2 id="delete-removed" className="ss-display text-[28px] sm:text-[32px]">
              What is deleted
            </h2>
            <ul className="mt-4 list-disc space-y-1 pl-5 text-sm text-ink">
              {REMOVED.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </section>

          <section aria-labelledby="delete-kept">
            <h2 id="delete-kept" className="ss-display text-[28px] sm:text-[32px]">
              What stays
            </h2>
            <ul className="mt-4 list-disc space-y-1 pl-5 text-sm text-ink">
              {KEPT.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </section>

          <section aria-labelledby="delete-confirm">
            <h2 id="delete-confirm" className="ss-display text-[28px] sm:text-[32px]">
              Confirm
            </h2>
            {target.blocked ? (
              <div className="mt-4 space-y-2 text-sm">
                <p className="text-ink">{target.blocked}</p>
                {target.blockedOrderId && (
                  <Link href={`/admin/orders/${target.blockedOrderId}`} className={LINK}>
                    Open the order
                  </Link>
                )}
                {DONATION_REASONS.includes(target.blocked) && (
                  <p className="text-ink-muted">
                    To find it, open the Stripe dashboard and look under Disputes.
                  </p>
                )}
                {RENEWAL_REASONS.includes(target.blocked) && (
                  <Link href={`/admin/membership/${target.userId}`} className={LINK}>
                    Open the member&apos;s page
                  </Link>
                )}
              </div>
            ) : (
              <div className="mt-4 space-y-4">
                <p className="max-w-3xl text-sm text-ink">
                  This cannot be undone. There is no copy to restore from.
                </p>
                {target.undeliveredOrders > 0 && (
                  <p className="max-w-3xl text-sm text-signal-danger">
                    {target.undeliveredOrders === 1
                      ? "This account has 1 paid order that is not delivered. It cannot be delivered once the account is gone."
                      : `This account has ${target.undeliveredOrders} paid orders that are not delivered. They cannot be delivered once the account is gone.`}
                  </p>
                )}
                <DeleteAccountForm
                  userId={target.userId}
                  confirmation={confirmationText(target)}
                  confirmWith={target.email ? "email address" : "account id"}
                  disputes={target.unmatchedDonations.map((donation) => ({
                    id: donation.id,
                    text: describeDonation(donation),
                  }))}
                />
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
