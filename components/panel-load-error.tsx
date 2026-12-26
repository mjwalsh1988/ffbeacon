import { Panel } from "@/components/dashboard-panel";

/**
 * Stands in for one league panel whose data could not be read. It says so, so a
 * failed panel never looks like an empty league.
 */
export function PanelLoadError({ id, title }: { id: string; title: string }) {
  return (
    <Panel id={id} headingFocusable title={title}>
      <p className="text-sm text-ink-muted">
        This panel could not be loaded. Reload the page to try again.
      </p>
    </Panel>
  );
}
