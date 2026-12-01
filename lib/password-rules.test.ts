import { describe, expect, it } from "vitest";
import { PASSWORD_RULES, passwordStrengthError } from "./password-rules";

// Supabase Auth's own symbol list. The rule here has to agree with it one
// character at a time, or the form accepts a password Supabase turns down.
const SUPABASE_SYMBOLS = "!@#$%^&*()_+-=[]{};'\\:\"|<>?,./`~";

describe("password rules", () => {
  const symbolRule = PASSWORD_RULES.find((rule) => rule.id === "symbol");

  it("counts every symbol Supabase counts", () => {
    expect(symbolRule).toBeDefined();
    for (const symbol of SUPABASE_SYMBOLS) {
      expect(symbolRule?.test(`Abcdefg1${symbol}`), symbol).toBe(true);
    }
  });

  it("counts nothing else as a symbol", () => {
    const extra: string[] = [];
    for (let code = 0; code < 256; code += 1) {
      const character = String.fromCharCode(code);
      if (SUPABASE_SYMBOLS.includes(character)) continue;
      if (symbolRule?.test(character)) extra.push(character);
    }
    expect(extra).toEqual([]);
  });

  it("names the first rule a password fails, and passes one that meets them all", () => {
    expect(passwordStrengthError("Ab1!")).toBe("Password must be at least 8 characters.");
    expect(passwordStrengthError("ABCDEFG1!")).toBe("Password needs a lowercase letter.");
    expect(passwordStrengthError("abcdefg1!")).toBe("Password needs an uppercase letter.");
    expect(passwordStrengthError("Abcdefgh!")).toBe("Password needs a number.");
    expect(passwordStrengthError("Abcdefg1 ")).toBe(
      "Password needs a symbol, such as ! @ # or $.",
    );
    expect(passwordStrengthError("Abcdefg1!")).toBeNull();
  });
});
