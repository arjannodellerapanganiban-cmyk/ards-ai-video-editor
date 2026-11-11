import { createHash, createHmac, timingSafeEqual } from "node:crypto";

export const SESSION_COOKIE = "ards_session";
export const SESSION_TTL_SEC = 12 * 60 * 60;

/**
 * Stateless signed session: "<expiry>.<hmac>". The signing key is derived
 * from ADMIN_TOKEN, so rotating the token invalidates every session. The
 * token itself is never placed in the cookie.
 */
function key(adminToken: string): Buffer {
  return createHmac("sha256", adminToken).update("ards-session-v1").digest();
}

function sign(adminToken: string, payload: string): string {
  return createHmac("sha256", key(adminToken)).update(payload).digest("base64url");
}

export function createSession(adminToken: string, now = Date.now()): string {
  const exp = Math.floor(now / 1000) + SESSION_TTL_SEC;
  return `${exp}.${sign(adminToken, String(exp))}`;
}

export function verifySession(
  adminToken: string,
  value: string | undefined,
  now = Date.now(),
): boolean {
  if (!value) return false;
  const [exp, mac] = value.split(".");
  if (!exp || !mac || !/^\d+$/.test(exp) || Number(exp) * 1000 <= now) return false;
  return safeEqual(mac, sign(adminToken, exp));
}

/** Constant-time comparison of arbitrary strings (hash first to equalise length). */
export function safeEqual(a: string, b: string): boolean {
  const ha = createHash("sha256").update(a).digest();
  const hb = createHash("sha256").update(b).digest();
  return timingSafeEqual(ha, hb);
}
