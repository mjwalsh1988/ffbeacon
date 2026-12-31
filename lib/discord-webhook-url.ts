/**
 * The one shape a stored Discord webhook address may have: a numeric id and a
 * token, with nothing after them. The senders add their own path and query, so
 * a trailing slash or a "?thread_id=" on the stored address breaks them.
 *
 * Discord issues webhooks on discord.com and its ptb/canary and legacy
 * discordapp.com hosts. Anchored at the start, and the path separator must come
 * straight after the host, so both `https://discord.com@evil.com/api/webhooks/`
 * and `https://discord.com.evil.com/api/webhooks/` are refused.
 */
const WEBHOOK_URL =
  /^https:\/\/(canary\.|ptb\.)?discord(app)?\.com\/api\/webhooks\/\d+\/[A-Za-z0-9_-]+$/;

export function isDiscordWebhookUrl(url: string): boolean {
  return WEBHOOK_URL.test(url);
}
