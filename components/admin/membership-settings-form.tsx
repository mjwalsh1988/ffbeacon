"use client";

/**
 * Every Beacon Plus setting. The server validates; a refused save marks each
 * bad field, announces the count and moves focus to the first one. A new paywall
 * date that touches sold memberships is asked about before it is saved.
 */

import { useEffect, useRef, useState, useTransition } from "react";
import { unstable_rethrow, useRouter } from "next/navigation";
import { saveMembershipSettingsAction } from "@/app/admin/membership/settings/actions";
import {
  premiumField,
  SALES_FIELD,
  type DateChangeQuestion,
  type FieldErrors,
  type SettingsDraft,
  type TextField,
} from "@/app/admin/membership/settings/form-model";
import { PREMIUM_FEATURES } from "@/lib/membership/features";
import { MembershipConfirmDialog } from "./membership-confirm-dialog";
import { MembershipSettingsField } from "./membership-settings-field";
import { MembershipSettingsGroup } from "./membership-settings-group";
import { MembershipSettingsToggle } from "./membership-settings-toggle";

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
].map((label, index) => ({ value: String(index + 1), label }));

/** A saved value that is no month stays selected, so the box does not show January. */
const monthOptions = (selected: string) =>
  MONTHS.some((month) => month.value === selected)
    ? MONTHS
    : [{ value: selected, label: `${selected} (not a month)` }, ...MONTHS];

const NO_ERRORS: FieldErrors = {};

export interface ReviewChoice {
  slug: string;
  name: string;
  onSale: boolean;
}

export function MembershipSettingsForm({
  initial,
  initialUpdatedAt,
  initialErrors = NO_ERRORS,
  reviews,
  dateWarning,
}: {
  initial: SettingsDraft;
  /** When the settings shown were saved, or null when none have been. Sent back on save. */
  initialUpdatedAt: string | null;
  /** For a saved row that is not valid: what each field needs before a save. */
  initialErrors?: FieldErrors;
  reviews: ReviewChoice[];
  /** What moving the paywall date does to memberships already sold. */
  dateWarning?: string;
}) {
  const router = useRouter();
  const [draft, setDraft] = useState(initial);
  const [updatedAt, setUpdatedAt] = useState(initialUpdatedAt);
  const [errors, setErrors] = useState<FieldErrors>(initialErrors);
  const [status, setStatus] = useState("");
  const [question, setQuestion] = useState<DateChangeQuestion | null>(null);
  const [pending, startTransition] = useTransition();
  const form = useRef<HTMLFormElement>(null);

  // After the errors render, so the focused field already carries its message.
  const loadedErrors = useRef(errors);
  useEffect(() => {
    // Focus moves after a refused save, not when the page opens.
    if (errors === loadedErrors.current) return;
    const first = Array.from(form.current?.elements ?? []).find((el) => errors[el.getAttribute("name") ?? ""]);
    if (first instanceof HTMLElement) first.focus();
  }, [errors]);

  const setText = (name: TextField, value: string) =>
    setDraft((prev) => ({ ...prev, text: { ...prev.text, [name]: value } }));
  const setFlag = (name: string, value: boolean) =>
    setDraft((prev) => ({ ...prev, flags: { ...prev.flags, [name]: value } }));

  const field = (name: TextField) => ({
    name,
    value: draft.text[name],
    error: errors[name],
    onChange: (value: string) => setText(name, value),
  });

  const reviewOptions = (selected: string) => {
    const options = reviews.map((r) => ({
      value: r.slug,
      label: r.onSale ? r.name : `${r.name} (off sale)`,
    }));
    if (!reviews.some((r) => r.slug === selected)) {
      options.unshift({ value: selected, label: `${selected} (no such product)` });
    }
    return options;
  };

  const save = (agreed?: string) => {
    setStatus("Saving.");
    startTransition(async () => {
      try {
        const result = await saveMembershipSettingsAction(draft, agreed, updatedAt);
        if (result.ok) {
          setErrors({});
          setDraft(result.draft);
          setUpdatedAt(result.updatedAt);
          setStatus(result.message);
          router.refresh();
          return;
        }
        setErrors(result.fieldErrors ?? {});
        setStatus(result.error);
        setQuestion(result.question ?? null);
      } catch (err) {
        // A redirect or a not found from the server is Next's to handle.
        unstable_rethrow(err);
        setStatus(
          "The answer did not arrive, so the settings may or may not have been saved. Reload the page to check before you try again.",
        );
      }
    });
  };
  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!pending) save();
  };
  // The dialog also reports its own closing after an answer, when there is no
  // question left, and that must not write over "Saving."
  const closeQuestion = () => {
    if (!question) return;
    setQuestion(null);
    setStatus("Nothing was saved. The form still has your changes.");
  };

  return (
    <>
      <form ref={form} onSubmit={submit} noValidate className="mt-6 space-y-8">
        <MembershipSettingsGroup title="Sales" intro="Whether people can buy Beacon Plus.">
          <MembershipSettingsToggle
            name={SALES_FIELD}
            label="Sell memberships"
            help="When off, visitors cannot buy a membership and no membership ads show, but your admin account can still check out to test it."
            checked={draft.flags[SALES_FIELD]}
            onChange={(value) => setFlag(SALES_FIELD, value)}
          />
        </MembershipSettingsGroup>

        <MembershipSettingsGroup
          title="Premium features"
          intro="A feature is paid only when its switch is on and the paywall start date has arrived. With the switch off it is free for everyone, whatever the date. The one date covers every feature."
        >
          <MembershipSettingsField
            {...field("programStartsOn")}
            type="date"
            label="Paywall start date (Eastern)"
            help="The paywall starts at midnight Eastern at the start of this day. A monthly or yearly membership bought before it starts no earlier than the date that was set here when it was bought. After an earlier date is saved, a shared Game Plan picture can show the full plan for about 15 more minutes, and a chat app may keep a copy it already has. The Terms page names this date in its own text, which has to be changed by hand."
            warning={dateWarning}
          />
          {PREMIUM_FEATURES.map((feature) => (
            <MembershipSettingsToggle
              key={feature.key}
              name={premiumField(feature.key)}
              label={feature.switchLabel}
              help={feature.switchHelp}
              checked={draft.flags[premiumField(feature.key)]}
              onChange={(value) => setFlag(premiumField(feature.key), value)}
            />
          ))}
          <MembershipSettingsField
            {...field("rankingBoards.freeLimit")}
            inputMode="numeric"
            label="Ranking boards with a free account"
            help="Used only while the ranking board switch above is on and the start date has arrived. Lowering it deletes nothing: an account over the limit can read and delete its boards, and edit them again once it is down to the limit."
          />
          <MembershipSettingsField
            {...field("rankingBoards.memberLimit")}
            inputMode="numeric"
            label="Ranking boards with Beacon Plus"
            help="The most any account can have. While the switch above is off, everyone has this limit."
          />
        </MembershipSettingsGroup>

        <MembershipSettingsGroup title="Season pass dates" intro="The stretch of each year a season pass gives access, in Eastern time.">
          <MembershipSettingsField
            {...field("season.startMonth")}
            options={monthOptions(draft.text["season.startMonth"])}
            label="Season start month"
            help="The month a season pass begins each year."
          />
          <MembershipSettingsField
            {...field("season.startDay")}
            inputMode="numeric"
            label="Season start day"
            help="The first day of access in that month."
          />
          <MembershipSettingsField
            {...field("season.endMonth")}
            options={monthOptions(draft.text["season.endMonth"])}
            label="Season end month"
            help="The month a season pass ends, in the year after it starts."
          />
          <MembershipSettingsField
            {...field("season.endDay")}
            inputMode="numeric"
            label="Season end day"
            help="The last day of access in that month."
          />
        </MembershipSettingsGroup>

        <MembershipSettingsGroup title="Mid-season price" intro="How the season pass gets cheaper as the season goes by.">
          <MembershipSettingsField
            {...field("season.stepDownCents")}
            inputMode="decimal"
            label="Reduction per month, in dollars"
            help="Taken off the season pass price for each month of the season already gone by."
          />
          <MembershipSettingsField
            {...field("season.stepFromMonth")}
            options={monthOptions(draft.text["season.stepFromMonth"])}
            label="First reduced month"
            help="The lower price starts on the 1st of this month and also counts the months gone by before it."
          />
          <MembershipSettingsField
            {...field("season.minPriceCents")}
            inputMode="decimal"
            label="Lowest season pass price, in dollars"
            help="The reductions never take the price below this."
          />
        </MembershipSettingsGroup>

        <MembershipSettingsGroup title="Included team reviews" intro="The free review code that comes with a paid season pass or year.">
          <MembershipSettingsField
            {...field("perks.season")}
            options={reviewOptions(draft.text["perks.season"])}
            label="Review with a season pass"
            help="The Basic Review a season pass code is for, and the one sold as the Basic add-on."
          />
          <MembershipSettingsField
            {...field("perks.yearly")}
            options={reviewOptions(draft.text["perks.yearly"])}
            label="Review with a year"
            help="The Premium Review a yearly code is for, and the one sold as the Premium add-on."
          />
          <MembershipSettingsField
            {...field("perks.validMonths")}
            inputMode="numeric"
            label="Review code lasts, in months"
            help="How long a new code works after it is issued, or after Beacon Plus starts if that is later. Codes already sent keep their end date."
          />
          <MembershipSettingsField
            {...field("perks.freeAddOnDiscountPercent")}
            inputMode="numeric"
            label="Add-on discount for a free membership, percent"
            help="Taken off a review added at checkout to a membership that a coupon made free."
          />
        </MembershipSettingsGroup>

        <MembershipSettingsGroup title="Reminder emails" intro="When members are emailed before a membership ends or renews.">
          <MembershipSettingsField
            {...field("reminders.expiryDays")}
            label="Days before a season or year ends"
            help="For a membership that will not renew, one email at each number of days, separated by commas."
          />
          <MembershipSettingsField
            {...field("reminders.monthlyExpiryDays")}
            label="Days before a single month ends"
            help="The same reminders for a one month membership that will not renew."
          />
          <MembershipSettingsField
            {...field("reminders.renewalDays")}
            inputMode="numeric"
            label="Days before a renewal"
            help="How long before a season pass or yearly renewal the member is told the date and amount. Monthly renewals get no reminder."
          />
        </MembershipSettingsGroup>

        <MembershipSettingsGroup title="Payments" intro="Declined cards and payments confirmed by hand.">
          <MembershipSettingsField
            {...field("graceDays")}
            inputMode="numeric"
            label="Grace days for a declined card"
            help="How many days access continues after a renewal payment fails."
          />
          <MembershipSettingsField
            {...field("manualActivationHours")}
            inputMode="numeric"
            label="PayPal and Venmo activation, in hours"
            help="Shown on /plus, at checkout, on the membership page and on membership order pages. Order emails, the locked Game Plan and the Terms still say 24 hours in fixed text."
          />
        </MembershipSettingsGroup>

        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" aria-disabled={pending} className="ss-btn ss-btn-sm">
            {pending ? "Saving" : "Save settings"}
          </button>
          <p role="status" aria-live="polite" className="text-sm text-ink">
            {status}
          </p>
        </div>
      </form>
      <MembershipConfirmDialog
        open={question !== null}
        title={question?.title ?? ""}
        body={question?.body ?? ""}
        confirmLabel="Move the date and save"
        cancelLabel="Do not save"
        onClose={closeQuestion}
        onConfirm={() => save(question?.key)}
      />
    </>
  );
}
