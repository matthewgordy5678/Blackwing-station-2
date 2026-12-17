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

export function notifyStation2AuthRequired(message?: string): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent('station2:auth-required', {
      detail: {
        message:
          message ||
          'Sign in with your authorized Google account (Owner or approved Editor) to run this Station 2 action.',
      },
    }),
  );
}

/**
 * Authenticated fetch wrapper that automatically attaches Station 2 session headers
 * and notifies the UI shell if a protected endpoint returns 401/403.
 */
export async function station2Fetch(
  input: RequestInfo | URL,
  init: RequestInit = {},
): Promise<Response> {
  const baseHeaders: Record<string, string> = {};
  if (init.headers instanceof Headers) {
    init.headers.forEach((v, k) => {
      baseHeaders[k] = v;
    });
  } else if (Array.isArray(init.headers)) {
    for (const [k, v] of init.headers) {
      baseHeaders[k] = v;
    }
  } else if (init.headers && typeof init.headers === 'object') {
    Object.assign(baseHeaders, init.headers as Record<string, string>);
  }

  const res = await fetch(input, {
    ...init,
    headers: getStation2AuthHeaders(baseHeaders),
  });

  if (res.status === 401 || res.status === 403) {
    let serverErr: string | undefined;
    try {
      const cloned = res.clone();
      const body = (await cloned.json()) as { error?: string };
      if (typeof body?.error === 'string' && body.error.trim()) {
        serverErr = body.error.trim();
      }
    } catch {
      // ignore non-JSON body
    }
    notifyStation2AuthRequired(serverErr);
  }
  return res;
}
