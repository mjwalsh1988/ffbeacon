/**
 * The customer's timeline: every visible event, oldest first, then the messages
 * we sent. The rows reach here through RLS, so an internal note cannot appear. A
 * message whose email did not go out is left off.
 */

import { formatEastern } from "@/lib/datetime";
import type { OrderEvent, OrderMessage } from "@/lib/commerce/types";
import { RULED } from "@/components/league-blueprint/sheet";
import { RichTextView } from "./rich-text-view";

function eventTitle(event: OrderEvent): string {
  return event.kind === "note" && event.actor === "admin" ? "A note from FF Beacon" : event.title;
}

export function OrderTimeline({
  events,
  messages,
  unread = false,
}: {
  events: OrderEvent[];
  messages: OrderMessage[];
  /** Some of the history or the messages did not load. */
  unread?: boolean;
}) {
  const sent = messages.filter((message) => message.status === "sent");
  return (
    <>
      {unread && (
        <p className="mb-3 text-sm font-semibold text-ink">
          Some of this history could not be loaded just now. Reload the page to see all of it.
        </p>
      )}
      <ol className={RULED}>
        {events.map((event) => (
          <li key={event.id} className="py-3">
            <p className="break-words text-sm font-semibold text-ink">{eventTitle(event)}</p>
            <p className="ss-fig mt-1 text-xs text-ink-muted">{formatEastern(event.created_at)}</p>
            {event.body && (
              <p className="mt-1 whitespace-pre-line break-words text-sm leading-relaxed text-ink-muted">
                {event.body}
              </p>
            )}
          </li>
        ))}
      </ol>
      {sent.length > 0 && (
        <div className="mt-6">
          <h3 className="text-sm font-bold text-ink">Messages from FF Beacon</h3>
          <ul role="list" className={`mt-2 ${RULED}`}>
            {sent.map((message) => (
              <li key={message.id}>
                <details className="py-1">
                  <summary className="flex min-h-11 cursor-pointer flex-col justify-center text-sm">
                    <span className="break-words font-semibold text-ink">{message.subject}</span>
                    <span className="ss-fig text-xs text-ink-muted">{formatEastern(message.created_at)}</span>
                  </summary>
                  <div className="pb-3 pt-2">
                    <RichTextView text={message.body_text} headingLevel={4} />
                  </div>
                </details>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}
