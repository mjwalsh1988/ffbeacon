/** Sleeper's own words for where a draft is, in the words the room shows. */
const LABELS: Record<string, string> = {
  pre_draft: "Draft not started",
  drafting: "Drafting now",
  paused: "Paused",
  complete: "Draft complete",
};

/** A status Sleeper adds later reads "Unknown", never as its raw code. */
export function draftStatusLabel(status: string | null): string {
  return (status !== null && LABELS[status]) || "Unknown";
}
