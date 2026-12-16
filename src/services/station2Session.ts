/**
 * In-memory Station 2 Owner session token store.
 *
 * Security rule: Never persist session or write tokens to localStorage or sessionStorage,
 * and never overwrite getter-only browser globals such as window.fetch.
 */

export type Station2ActiveRole = 'owner' | 'editor' | 'viewer' | null;

let inMemorySessionToken: string | null = null;
let inMemorySessionExpiresAt: string | null = null;
let inMemorySessionRole: Station2ActiveRole = null;

export function setStation2SessionToken(
  token: string | null,
  expiresAt: string | null = null,
  role: Station2ActiveRole = null,
): void {
  inMemorySessionToken = token && token.trim() ? token.trim() : null;
  inMemorySessionExpiresAt = expiresAt;
  inMemorySessionRole = inMemorySessionToken ? role : null;
}

export function getStation2SessionToken(): string | null {
  return inMemorySessionToken;
}

export function getStation2SessionExpiresAt(): string | null {
  return inMemorySessionExpiresAt;
}

export function getStation2SessionRole(): Station2ActiveRole {
  return inMemorySessionRole;
}

export function getStation2AuthHeaders(extra: Record<string, string> = {}): Record<string, string> {
  const headers: Record<string, string> = { ...extra };
  if (inMemorySessionToken) {
    headers['X-Station2-Session'] = inMemorySessionToken;
    if (!headers.Authorization) {
      headers.Authorization = `Bearer ${inMemorySessionToken}`;
    }
  }
  return headers;
}
