import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

const DEFAULT_OWNER_EMAIL = 'matthewgordy5678@gmail.com';
const SESSION_TTL_SECONDS = 60 * 60 * 8; // 8 hours

export type Station2SessionRole = 'owner' | 'editor' | 'viewer';

export type CollaboratorRoleResolver = (email: string) => Station2SessionRole | null;

export interface VerifiedFirebaseIdentity {
  uid: string;
  email: string;
  emailVerified: boolean;
  isOwner: boolean;
  role: Station2SessionRole;
  issuedAt: number;
  expiresAt: number;
}

export interface SignedSessionPayload {
  uid: string;
  email: string;
  role: Station2SessionRole;
  iat: number;
  exp: number;
}

let cachedCerts: { certs: Record<string, string>; expiresAtMs: number } | null = null;

function base64UrlDecode(segment: string): Buffer {
  const padded = segment.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  return Buffer.from(padded + '='.repeat(padLen), 'base64');
}

function base64UrlEncode(buf: Buffer): string {
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function loadFirebaseProjectId(rootDir: string): string {
  try {
    const configPath = path.resolve(rootDir, 'firebase-applet-config.json');
    if (fs.existsSync(configPath)) {
      const parsed = JSON.parse(fs.readFileSync(configPath, 'utf8')) as { projectId?: unknown };
      if (typeof parsed.projectId === 'string' && parsed.projectId.trim()) {
        return parsed.projectId.trim();
      }
    }
  } catch {
    // Fallback below
  }
  return (process.env.FIREBASE_PROJECT_ID ?? '').trim() || 'gen-lang-client-0881592012';
}

async function fetchGooglePublicCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (cachedCerts && cachedCerts.expiresAtMs > now) {
    return cachedCerts.certs;
  }
  const response = await fetch(GOOGLE_CERTS_URL, {
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) {
    throw new Error(`Failed to retrieve Firebase public signing certificates (HTTP ${response.status}).`);
  }
  const certs = (await response.json()) as Record<string, string>;
  const cacheControl = response.headers.get('cache-control') ?? '';
  const maxAgeMatch = /max-age=(\d+)/i.exec(cacheControl);
  const maxAgeSec = maxAgeMatch ? Math.min(Number(maxAgeMatch[1]), 3600) : 300;
  cachedCerts = { certs, expiresAtMs: now + maxAgeSec * 1000 };
  return certs;
}

export async function verifyFirebaseIdToken(
  idToken: string,
  expectedProjectId: string,
  env: NodeJS.ProcessEnv = process.env,
  customCerts?: Record<string, string>,
  resolveRole?: CollaboratorRoleResolver,
): Promise<{ ok: true; identity: VerifiedFirebaseIdentity } | { ok: false; error: string }> {
  const parts = idToken.trim().split('.');
  if (parts.length !== 3) {
    return { ok: false, error: 'Malformed Firebase ID token.' };
  }

  let header: { alg?: string; kid?: string };
  let claims: {
    iss?: string;
    aud?: string;
    sub?: string;
    email?: string;
    email_verified?: boolean;
    iat?: number;
    exp?: number;
    auth_time?: number;
  };
  try {
    header = JSON.parse(base64UrlDecode(parts[0]).toString('utf8')) as { alg?: string; kid?: string };
    claims = JSON.parse(base64UrlDecode(parts[1]).toString('utf8')) as typeof claims;
  } catch {
    return { ok: false, error: 'Unable to decode Firebase ID token segments.' };
  }

  if (header.alg !== 'RS256' || !header.kid) {
    return { ok: false, error: 'Unsupported Firebase ID token algorithm or missing key ID.' };
  }

  let certs: Record<string, string>;
  try {
    certs = customCerts ?? (await fetchGooglePublicCerts());
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Unable to fetch Firebase public keys.' };
  }

  const pem = certs[header.kid];
  if (!pem) {
    return { ok: false, error: 'Firebase ID token key ID is not recognized.' };
  }

  const signingInput = Buffer.from(`${parts[0]}.${parts[1]}`, 'utf8');
  const signature = base64UrlDecode(parts[2]);
  const validSig = crypto.verify('RSA-SHA256', signingInput, pem, signature);
  if (!validSig) {
    return { ok: false, error: 'Firebase ID token cryptographic signature is invalid.' };
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const expectedIssuer = `https://securetoken.google.com/${expectedProjectId}`;
  if (claims.iss !== expectedIssuer) {
    return { ok: false, error: 'Firebase ID token issuer mismatch.' };
  }
  if (claims.aud !== expectedProjectId) {
    return { ok: false, error: 'Firebase ID token audience mismatch.' };
  }
  if (typeof claims.sub !== 'string' || !claims.sub.trim() || claims.sub.length > 128) {
    return { ok: false, error: 'Firebase ID token subject (UID) is missing or invalid.' };
  }
  if (typeof claims.exp !== 'number' || claims.exp <= nowSec) {
    return { ok: false, error: 'Firebase ID token has expired.' };
  }
  if (typeof claims.iat !== 'number' || claims.iat > nowSec + 300) {
    return { ok: false, error: 'Firebase ID token issued-at timestamp is invalid.' };
  }
  if (claims.email_verified !== true || typeof claims.email !== 'string') {
    return { ok: false, error: 'Verified email address is required for Station 2 access.' };
  }

  const normalizedEmail = claims.email.trim().toLowerCase();
  const allowedOwnerEmail = (env.STATION2_OWNER_EMAIL ?? DEFAULT_OWNER_EMAIL).trim().toLowerCase();
  const resolvedRole: Station2SessionRole | null =
    normalizedEmail === allowedOwnerEmail ? 'owner' : (resolveRole ? resolveRole(normalizedEmail) : null);

  if (!resolvedRole) {
    return {
      ok: false,
      error: 'Signed-in Firebase account is not on the Station 2 Owner or allowed collaborator list.',
    };
  }

  return {
    ok: true,
    identity: {
      uid: claims.sub,
      email: normalizedEmail,
      emailVerified: true,
      isOwner: resolvedRole === 'owner',
      role: resolvedRole,
      issuedAt: claims.iat,
      expiresAt: claims.exp,
    },
  };
}

export class Station2SessionManager {
  private readonly signingKey: Buffer;
  private readonly projectId: string;
  private readonly env: NodeJS.ProcessEnv;
  private readonly resolveRole?: CollaboratorRoleResolver;

  constructor(
    rootDir: string,
    env: NodeJS.ProcessEnv = process.env,
    resolveRole?: CollaboratorRoleResolver,
  ) {
    this.projectId = loadFirebaseProjectId(rootDir);
    this.env = env;
    this.resolveRole = resolveRole;
    const configuredSecret = (env.SESSION_SECRET ?? '').trim();
    this.signingKey =
      configuredSecret.length >= 32
        ? crypto.createHash('sha256').update(configuredSecret, 'utf8').digest()
        : crypto.randomBytes(32);
  }

  getProjectId(): string {
    return this.projectId;
  }

  hasPersistentSessionSecret(): boolean {
    return (this.env.SESSION_SECRET ?? '').trim().length >= 32;
  }

  issueSessionToken(identity: VerifiedFirebaseIdentity): { token: string; expiresAt: string } {
    const nowSec = Math.floor(Date.now() / 1000);
    const payload: SignedSessionPayload = {
      uid: identity.uid,
      email: identity.email.trim().toLowerCase(),
      role: identity.role,
      iat: nowSec,
      exp: nowSec + SESSION_TTL_SECONDS,
    };
    const encodedPayload = base64UrlEncode(Buffer.from(JSON.stringify(payload), 'utf8'));
    const sig = base64UrlEncode(
      crypto.createHmac('sha256', this.signingKey).update(encodedPayload, 'utf8').digest(),
    );
    return {
      token: `s2.${encodedPayload}.${sig}`,
      expiresAt: new Date(payload.exp * 1000).toISOString(),
    };
  }

  verifySessionToken(token: string): { ok: true; session: SignedSessionPayload } | { ok: false; error: string } {
    const trimmed = token.trim();
    const parts = trimmed.split('.');
    if (parts.length !== 3 || parts[0] !== 's2') {
      return { ok: false, error: 'Malformed Station 2 session token.' };
    }
    const expectedSig = base64UrlEncode(
      crypto.createHmac('sha256', this.signingKey).update(parts[1], 'utf8').digest(),
    );
    const providedBuf = Buffer.from(parts[2], 'utf8');
    const expectedBuf = Buffer.from(expectedSig, 'utf8');
    if (providedBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(providedBuf, expectedBuf)) {
      return { ok: false, error: 'Invalid Station 2 session signature.' };
    }
    try {
      const payload = JSON.parse(base64UrlDecode(parts[1]).toString('utf8')) as SignedSessionPayload;
      const nowSec = Math.floor(Date.now() / 1000);
      if (
        typeof payload.exp !== 'number' ||
        payload.exp <= nowSec ||
        (payload.role !== 'owner' && payload.role !== 'editor' && payload.role !== 'viewer')
      ) {
        return { ok: false, error: 'Station 2 session token expired.' };
      }
      // Re-validate live collaborator role on every check so revoking or downgrading takes effect immediately
      if (payload.role !== 'owner' && this.resolveRole) {
        const liveRole = this.resolveRole(payload.email);
        if (!liveRole) {
          return { ok: false, error: 'Collaborator access has been paused or revoked by the Owner.' };
        }
        return { ok: true, session: { ...payload, role: liveRole } };
      }
      return { ok: true, session: payload };
    } catch {
      return { ok: false, error: 'Unable to parse Station 2 session payload.' };
    }
  }

  async verifyFirebaseTokenAndCreateSession(
    idToken: string,
    customCerts?: Record<string, string>,
  ): Promise<
    | { ok: true; identity: VerifiedFirebaseIdentity; sessionToken: string; expiresAt: string }
    | { ok: false; error: string }
  > {
    const verified = await verifyFirebaseIdToken(
      idToken,
      this.projectId,
      this.env,
      customCerts,
      this.resolveRole,
    );
    if (!verified.ok) {
      return verified;
    }
    const { token, expiresAt } = this.issueSessionToken(verified.identity);
    return {
      ok: true,
      identity: verified.identity,
      sessionToken: token,
      expiresAt,
    };
  }
}

export function isVerifiedLoopbackSocket(remoteAddress: string | undefined): boolean {
  if (!remoteAddress) return false;
  const normalized = remoteAddress.trim();
  return (
    normalized === '127.0.0.1' ||
    normalized === '::1' ||
    normalized === '::ffff:127.0.0.1'
  );
}
