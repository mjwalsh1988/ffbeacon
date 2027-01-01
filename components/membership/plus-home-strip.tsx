import { useId, type ReactNode } from "react";
import Link from "next/link";
import type { Route } from "next";
import { formatMoney } from "@/lib/commerce/constants";
import { boardBenefitSentence, mockBoardsSentence } from "@/lib/membership/copy";
import type { PlusVariant } from "@/lib/membership/offers";
import type { PlusPageModel } from "@/lib/membership/plus-page";

export function PlusHomeStrip({
  variant,
  startDate,
  monthlyCents,
  boardLimit = null,
  mockDraft = false,
  mockBoards = null,
  preview,
  headingLevel: Heading = "h2",
}: {
  variant: PlusVariant;
  startDate: string;
  monthlyCents: number;
  /** A member's ranking board limit. Null while every account has the same limit. */
  boardLimit?: number | null;
  /** The mock draft switch is on. */
  mockDraft?: boolean;
  /** Ranking boards in mock drafts, when they are sold. */
  mockBoards?: PlusPageModel["mockBoards"];
  /** The decorative preview, already aria-hidden by its owner. */
  preview?: ReactNode;
  headingLevel?: "h2" | "h3" | "h4";
}) {
  const id = useId();
  const after = variant === "after";
  const mockMeaning = "A mock draft is a practice draft that does not count.";
  // Before the paywall date the last line says it, so the date is said once.
  const mockFrom = mockBoards?.from;
  return (
    <section aria-labelledby={id} className="border-t border-line pt-6">
      <div className="grid gap-6 lg:grid-cols-2 lg:items-center">
        <div className="min-w-0">
          <p className="ss-kicker">{after ? "Beacon Plus" : `Free until ${startDate}`}</p>
          <Heading id={id} className="ss-display mt-1 text-3xl text-ink sm:text-4xl">
            A plan for the team you have
          </Heading>
          <p className="mt-2 text-ink-muted">
            Get a Game Plan for each Sleeper team you run: a grade at every position, who to sell and who to keep, and
            trades you can send today.{boardLimit === null ? "" : ` ${boardBenefitSentence(boardLimit)}`}
            {mockBoards && !mockFrom ? ` ${mockBoardsSentence(null)} ${mockMeaning}` : ""}
          </p>
          <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center">
            <Link href={(after ? "/plus" : "/tools/league-pulse") as Route} className="ss-btn ss-btn-violet min-h-11">
              {after ? "See Beacon Plus" : "Open League Pulse"}
            </Link>
            <Link href={(after ? "/plus/example" : "/plus") as Route} className="inline-flex min-h-11 items-center font-semibold underline underline-offset-2">
              {after ? "Read an example" : "About Beacon Plus"}
            </Link>
          </div>
          <p className="mt-3 text-sm text-ink-muted">
            {after
              ? `From ${formatMoney(monthlyCents)} a month. Your overall grade${mockDraft ? " and mock drafts are" : " is"} free with an account.`
              : `Game Plan becomes part of Beacon Plus on ${startDate}.${
                  mockFrom
                    ? ` From that date you also need Beacon Plus to use your own rankings, or a staff member's, in a mock draft. ${mockMeaning}`
                    : ""
                }`}
          </p>
        </div>
        {preview}
      </div>
    </section>
  );
}
