import type { Metadata } from "next";
import Link from "next/link";
import type { Route } from "next";
import { PageBody } from "@/components/app-shell/page-body";
import { PageMasthead } from "@/components/app-shell/page-masthead";
import { ExampleGamePlan } from "@/components/membership/example-game-plan";
import { pageShareMetadata } from "@/lib/page-og";

const TITLE = "An example Game Plan";
const DESCRIPTION =
  "A made-up team in a made-up league, showing what a Beacon Plus Game Plan says: priorities, buy and sell calls, trades and grades.";

export const metadata: Metadata = {
  alternates: { canonical: "/plus/example" },
  title: TITLE,
  description: DESCRIPTION,
  ...pageShareMetadata({ key: "plus", title: TITLE, description: DESCRIPTION, path: "/plus/example" }),
};

/** /plus/example, for a reader with no league to try it on. */
export default function PlusExamplePage() {
  return (
    <main id="main">
      <PageBody>
        <PageMasthead eyebrow="Beacon Plus" title={TITLE} />
        <ExampleGamePlan standalone />
        <p className="mt-6">
          <Link href={"/plus" as Route} className="inline-flex min-h-11 items-center font-semibold underline underline-offset-2">
            About Beacon Plus
          </Link>
        </p>
      </PageBody>
    </main>
  );
}
