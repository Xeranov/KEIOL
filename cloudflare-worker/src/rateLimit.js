/**
 * D1-backed Rate Limiter (UASS API Rule 3)
 */

export async function checkRateLimit(db, rateKey, maxHits, windowSec) {
  const now = Date.now();
  const resetAt = now + windowSec * 1000;

  const existing = await db
    .prepare('SELECT count, reset_at FROM rate_limits WHERE rate_key = ?')
    .bind(rateKey)
    .first();

  if (!existing || existing.reset_at <= now) {
    await db
      .prepare(
        'INSERT INTO rate_limits (rate_key, count, reset_at) VALUES (?, 1, ?) ' +
        'ON CONFLICT(rate_key) DO UPDATE SET count = 1, reset_at = excluded.reset_at'
      )
      .bind(rateKey, resetAt)
      .run();
    return { allowed: true, remaining: maxHits - 1, retryAfterSec: 0 };
  }

  if (existing.count >= maxHits) {
    const retryAfterSec = Math.max(1, Math.ceil((existing.reset_at - now) / 1000));
    return { allowed: false, remaining: 0, retryAfterSec };
  }

  await db
    .prepare('UPDATE rate_limits SET count = count + 1 WHERE rate_key = ?')
    .bind(rateKey)
    .run();

  return {
    allowed: true,
    remaining: Math.max(0, maxHits - (existing.count + 1)),
    retryAfterSec: 0
  };
}
