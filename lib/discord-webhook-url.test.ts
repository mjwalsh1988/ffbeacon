import { describe, expect, it } from "vitest";
import { isDiscordWebhookUrl } from "./discord-webhook-url";

describe("isDiscordWebhookUrl", () => {
  it.each([
    "https://discord.com/api/webhooks/123/ab_C-d",
    "https://canary.discord.com/api/webhooks/1/x",
    "https://discordapp.com/api/webhooks/1/x",
  ])("accepts %s", (url) => expect(isDiscordWebhookUrl(url)).toBe(true));

  it.each([
    "https://discord.com/api/webhooks/1/x?thread_id=2",
    "https://discord.com/api/webhooks/1/x/",
    "https://discord.com/api/webhooks/1/x#a",
    "https://discord.com/api/webhooks/1",
    "https://discord.com/api/webhooks/abc/x",
    "https://discord.com/api/v10/webhooks/1/x",
    "https://discord.com.evil.com/api/webhooks/1/x",
    "https://discord.com@evil.com/api/webhooks/1/x",
  ])("refuses %s", (url) => expect(isDiscordWebhookUrl(url)).toBe(false));
});
