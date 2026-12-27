/**
 * CenteredColumn: the page column of a single-form account page (sign in, the
 * emailed link confirmation, password reset). The masthead and the form sit in
 * one narrow column in the middle of the page. The text stays left aligned, so
 * labels and errors line up with their fields.
 *
 * These routes are on the reading tier (lib/page-width.ts), where `.ss-page`
 * pads the right side to keep the column at the left edge. The `pr` utility
 * puts the ordinary side padding back so `mx-auto` centers in the page. On a
 * phone the column is narrower than its cap and nothing changes.
 */

import type { ReactNode } from "react";
import { PageBody } from "./page-body";

export function CenteredColumn({ children }: { children: ReactNode }) {
  return (
    <PageBody className="pr-[var(--page-pad)]">
      <div className="mx-auto w-full max-w-md">{children}</div>
    </PageBody>
  );
}
