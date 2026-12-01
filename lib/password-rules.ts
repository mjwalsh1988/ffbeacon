/**
 * The one set of password rules, shared by the sign-up form, the account
 * password form and the server action behind it.
 *
 * Supabase Auth enforces the same rules itself (Authentication, Sign In /
 * Providers, Email: minimum length 8, and "Lowercase, uppercase letters,
 * digits and symbols"), so these rules and Supabase's agree. Change the two
 * together. Supabase also turns down a password over 72 characters or one
 * found in a known breach, and says so in its own words. The symbol list
 * below is Supabase's own list, character for character: a space or an
 * accented letter is not a symbol to Supabase, so it is not one here either.
 */

export type PasswordRule = {
  id: string;
  label: string;
  /** What the server says when this rule is the first one not met. */
  error: string;
  test: (value: string) => boolean;
};

export const PASSWORD_MIN_LENGTH = 8;

const SYMBOL = /[!@#$%^&*()_+\-=[\]{};'\\:"|<>?,./`~]/;

export const PASSWORD_RULES: readonly PasswordRule[] = [
  {
    id: "length",
    label: `At least ${PASSWORD_MIN_LENGTH} characters`,
    error: `Password must be at least ${PASSWORD_MIN_LENGTH} characters.`,
    test: (v) => v.length >= PASSWORD_MIN_LENGTH,
  },
  {
    id: "lower",
    label: "A lowercase letter (a-z)",
    error: "Password needs a lowercase letter.",
    test: (v) => /[a-z]/.test(v),
  },
  {
    id: "upper",
    label: "An uppercase letter (A-Z)",
    error: "Password needs an uppercase letter.",
    test: (v) => /[A-Z]/.test(v),
  },
  {
    id: "number",
    label: "A number (0-9)",
    error: "Password needs a number.",
    test: (v) => /[0-9]/.test(v),
  },
  {
    id: "symbol",
    label: "A symbol (e.g. !, @, #, $)",
    error: "Password needs a symbol, such as ! @ # or $.",
    test: (v) => SYMBOL.test(v),
  },
];

/** The first rule a password fails, in words, or null when it meets them all. */
export function passwordStrengthError(password: string): string | null {
  for (const rule of PASSWORD_RULES) {
    if (!rule.test(password)) return rule.error;
  }
  return null;
}
