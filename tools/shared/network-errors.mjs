/**
 * tools/shared/network-errors.mjs
 *
 * Single source of truth for offline sandbox network error detection
 * and fast-fail exit code (78).
 */

export const SANDBOX_NETWORK_BLOCKED_EXIT_CODE = 78;

const SANDBOX_NET_CODES = new Set([
  'ENOTFOUND',
  'EAI_AGAIN',
  'ENETUNREACH',
  'ECONNREFUSED',
]);

const SANDBOX_NET_MSG_RE =
  /(?:\b(?:ENOTFOUND|EAI_AGAIN|ERR_NAME_NOT_RESOLVED|ERR_INTERNET_DISCONNECTED|ENETUNREACH|ECONNREFUSED)\b|getaddrinfo)/i;

export function isSandboxNetworkError(err) {
  if (!err) return false;
  const code = String(err?.code || err?.cause?.code || '').toUpperCase();
  if (SANDBOX_NET_CODES.has(code)) return true;
  const msg = err instanceof Error ? err.message : String(err);
  return SANDBOX_NET_MSG_RE.test(msg);
}
