"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useAdminAnnouncer } from "@/components/admin/admin-controls";

/**
 * What became of the answer email, shown on the page the accept form lands on.
 * Announced after mount: text already on a newly loaded page is not read out.
 */
export function GuideAnswerEmailNotice({ sent }: { sent: boolean }) {
  const { announce, region } = useAdminAnnouncer();
  const message = sent
    ? "Answer published and emailed to the person who asked."
    : "Answer published, but we could not confirm the email was sent. Write to the person who asked.";

  useEffect(() => {
    announce(message);
  }, [announce, message]);

  return (
    <div className="border-t border-line pt-6">
      {region}
      <p className="text-sm leading-relaxed text-ink">{message}</p>
      {!sent && (
        <Link
          href="/admin/signal-guide/submissions?view=handled"
          className="ss-link inline-flex min-h-[44px] items-center text-sm text-violet-ink"
        >
          Find their address under handled
        </Link>
      )}
    </div>
  );
}
