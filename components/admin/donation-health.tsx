/**
 * The donation problems the owner has to act on: receipts that never went out
 * and open disputes. It is on the page as well as in email because an alert sent
 * through the email service cannot report that service being down.
 */
export function DonationHealth({
  unsentReceipts,
  openDisputes,
}: {
  /** Null when the count could not be read. */
  unsentReceipts: number | null;
  openDisputes: number | null;
}) {
  return (
    <section aria-labelledby="admin-donations-heading">
      <p className="ss-kicker">Health</p>
      <h2
        id="admin-donations-heading"
        className="ss-display text-[28px] sm:text-[32px] mt-2"
      >
        Donations
      </h2>
      <dl className="mt-6 grid gap-x-4 gap-y-4 sm:grid-cols-2">
        <Count label="Receipts not sent after an hour" value={unsentReceipts} />
        <Count label="Open disputes" value={openDisputes} />
      </dl>
      {(unsentReceipts ?? 0) > 0 && (
        <p className="mt-4 text-sm leading-relaxed text-signal-danger">
          Run npm run donate:receipts to send what can still be sent.
        </p>
      )}
      {(openDisputes ?? 0) > 0 && (
        <p className="mt-4 text-sm leading-relaxed text-signal-danger">
          Answer any dispute you have not answered yet in the Stripe Dashboard
          before its deadline.
        </p>
      )}
    </section>
  );
}

function Count({ label, value }: { label: string; value: number | null }) {
  return (
    <div className="border-t border-line-soft pt-4">
      <dt className="ss-label font-semibold text-ink-subtle">{label}</dt>
      <dd className="mt-1 font-mono text-2xl font-bold tabular-nums text-ink">
        {value === null ? "Not available" : value}
      </dd>
    </div>
  );
}
