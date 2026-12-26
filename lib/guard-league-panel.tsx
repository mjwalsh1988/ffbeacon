import type { ReactNode } from "react";
import { unstable_rethrow } from "next/navigation";
import { PanelLoadError } from "@/components/panel-load-error";

/**
 * Runs one panel's loader so a failed read costs that panel, not the page.
 * Every failure is logged, and the errors Next.js uses for notFound() and
 * redirect() are passed on. A null `panel` draws nothing in place of the
 * failed one, for a block that sells something.
 */
export async function guardPanel(
  panel: { id: string; title: string } | null,
  render: () => Promise<ReactNode>,
): Promise<ReactNode> {
  try {
    return await render();
  } catch (error) {
    unstable_rethrow(error);
    console.error(`[league] ${panel?.id ?? "offer"} panel failed`, error);
    return panel ? <PanelLoadError id={panel.id} title={panel.title} /> : null;
  }
}
