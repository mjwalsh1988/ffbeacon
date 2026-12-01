import { Check, Circle } from "lucide-react";
import type { PasswordRule } from "@/lib/password-rules";

/**
 * The live checklist under a new-password field: one line that sums up how
 * many rules are met, announced as the reader types, and the list of rules
 * with each one marked met or not yet. `id` goes on the list, so the field
 * can point at it with aria-describedby.
 */
export function PasswordRules({
  id,
  rules,
}: {
  id: string;
  rules: ReadonlyArray<PasswordRule & { passed: boolean }>;
}) {
  const passedCount = rules.filter((r) => r.passed).length;
  const allPassed = passedCount === rules.length;
  return (
    <div className="mt-2 space-y-2">
      {/* Live region carries a compact summary that announces as the user
          types. The full list below is static enough for screen readers
          to navigate; the summary is the at-a-glance signal. */}
      <p
        id={`${id}-summary`}
        aria-live="polite"
        className={`text-xs font-medium ${
          allPassed ? "text-signal-success" : "text-ink-muted"
        }`}
      >
        {allPassed
          ? "All password requirements met."
          : `Password strength: ${passedCount} of ${rules.length} requirements met.`}
      </p>
      <ul
        id={id}
        role="list"
        aria-label="Password requirements"
        className="space-y-1"
      >
        {rules.map((rule) => (
          <li
            key={rule.id}
            className={`flex items-start gap-2 text-xs leading-relaxed ${
              rule.passed ? "text-signal-success" : "text-ink-muted"
            }`}
          >
            {rule.passed ? (
              <Check
                aria-hidden="true"
                className="mt-0.5 h-3.5 w-3.5 shrink-0"
              />
            ) : (
              <Circle
                aria-hidden="true"
                className="mt-0.5 h-3.5 w-3.5 shrink-0"
              />
            )}
            {/* Visually-hidden state prefix so screen readers hear "Met:" or
                "Not yet:" before the rule text, instead of relying on icon
                shape alone. */}
            <span>
              <span className="sr-only">
                {rule.passed ? "Met: " : "Not yet: "}
              </span>
              {rule.label}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
