import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import {
  RESET_TOKEN_COOKIE,
  RESET_VERIFIED_COOKIE,
} from "@/lib/password-reset";
import { GET } from "./route";

const TOKEN = "0123456789abcdef".repeat(3) + "01234567";

function visit(query: string, headers: Record<string, string> = {}) {
  return GET(
    new NextRequest(`https://ffbeacon.com/auth/reset${query}`, { headers }),
  );
}

describe("/auth/reset", () => {
  it("moves the token into an httpOnly cookie for the reset page and leaves it out of the address", async () => {
    const response = await visit(`?token_hash=${TOKEN}`);
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe(
      "https://ffbeacon.com/reset-password",
    );
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("referrer-policy")).toBe("no-referrer");
    const cookie = response.cookies.get(RESET_TOKEN_COOKIE);
    expect(cookie?.value).toBe(TOKEN);
    expect(cookie).toMatchObject({
      httpOnly: true,
      sameSite: "lax",
      path: "/reset-password",
      maxAge: 3600,
    });
  });

  it("clears a marker left by an earlier reset", async () => {
    const response = await visit(`?token_hash=${TOKEN}`);
    expect(response.cookies.get(RESET_VERIFIED_COOKIE)).toMatchObject({
      value: "",
      maxAge: 0,
    });
  });

  it("sets no cookie for a request that is not a page navigation, so another site cannot plant or overwrite a token", async () => {
    for (const mode of ["no-cors", "cors", "same-origin"]) {
      const response = await visit(`?token_hash=${TOKEN}`, {
        "sec-fetch-mode": mode,
      });
      expect(response.cookies.getAll(), mode).toEqual([]);
    }
    const navigation = await visit(`?token_hash=${TOKEN}`, {
      "sec-fetch-mode": "navigate",
    });
    expect(navigation.cookies.get(RESET_TOKEN_COOKIE)?.value).toBe(TOKEN);
  });

  it("stores nothing that is not shaped like a token, and never redirects anywhere else", async () => {
    for (const query of [
      "",
      "?token_hash=",
      "?token_hash=short",
      "?token_hash=%3Cscript%3E&next=https://evil.example",
    ]) {
      const response = await visit(query);
      expect(response.headers.get("location")).toBe(
        "https://ffbeacon.com/reset-password",
      );
      expect(response.cookies.get(RESET_TOKEN_COOKIE)?.value ?? "").toBe("");
    }
  });
});
