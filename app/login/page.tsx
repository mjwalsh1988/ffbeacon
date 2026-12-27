import type { Metadata } from "next";
import { CenteredColumn } from "@/components/app-shell/centered-column";
import { PageMasthead } from "@/components/app-shell/page-masthead";
import { pageShareMetadata } from "@/lib/page-og";
import { LoginForm } from "./login-form";

export const metadata: Metadata = {
  title: "Sign in",
  description:
    "Sign in or create an FF Beacon account to vote, save your Sleeper username, and follow players.",
  ...pageShareMetadata({
    key: "login",
    title: "Sign in to FF Beacon",
    description:
      "Sign in or create an FF Beacon account to vote, save your Sleeper username, and follow players.",
    path: "/login",
  }),
};

export default function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; sent?: string; next?: string }>;
}) {
  return (
    <main id="main">
      <CenteredColumn>
        <PageMasthead eyebrow="Account" title="Sign in or register" />
        <div className="mt-8">
          <LoginForm searchParamsPromise={searchParams} />
        </div>
      </CenteredColumn>
    </main>
  );
}
