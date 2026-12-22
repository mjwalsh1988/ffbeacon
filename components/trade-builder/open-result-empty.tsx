/** What the open builder's result region says before a check has run. */
export function OpenResultEmpty({ canRun }: { canRun: boolean }) {
  return (
    <div className="py-6">
      <p className="text-base font-bold text-ink">
        {canRun ? "You're all set. Run the check." : "Your verdict shows up here"}
      </p>
      <p className="mt-1 max-w-md text-sm text-ink-muted">
        {canRun
          ? "Press Run Signal Check to see who wins, by how much, and why."
          : "Pick your format, add players to both sides, then run the check to get the Beacon Verdict."}
      </p>
    </div>
  );
}
