/**
 * Client-side Firebase Auth + Google Drive OAuth token manager.
 *
 * Security invariants (per workspace-integration guidelines):
 *  - Access token is cached strictly in memory (never written to localStorage/sessionStorage).
 *  - Requests only the minimum configured Google Drive scopes (drive.readonly + drive.file).
 *  - Clears cached token immediately on sign-out or HTTP 401 token expiry.
 */

import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  type User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

export const DEFAULT_BLACKWING_DRIVE_FILE_ID = '1kzJvFic3FGAsRGgqZMiOWjMBG3vW3yID';
export const DEFAULT_BLACKWING_DRIVE_URL =
  'https://drive.google.com/file/d/1kzJvFic3FGAsRGgqZMiOWjMBG3vW3yID/view?usp=drivesdk';

export const DRIVE_SCOPES = [
  'https://www.googleapis.com/auth/drive.readonly',
  'https://www.googleapis.com/auth/drive.file',
] as const;

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
const auth = getAuth(app);

const provider = new GoogleAuthProvider();
for (const scope of DRIVE_SCOPES) {
  provider.addScope(scope);
}

let isSigningIn = false;
let cachedAccessToken: string | null = null;

export function parseDriveFileId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  // Match /file/d/<ID>, /document/d/<ID>, ?id=<ID>, or raw Drive ID
  const pathMatch = /\/d\/([a-zA-Z0-9_-]{10,80})/.exec(trimmed);
  if (pathMatch?.[1]) return pathMatch[1];

  const queryMatch = /[?&]id=([a-zA-Z0-9_-]{10,80})/.exec(trimmed);
  if (queryMatch?.[1]) return queryMatch[1];

  if (/^[a-zA-Z0-9_-]{10,80}$/.test(trimmed)) {
    return trimmed;
  }
  return null;
}

export function initDriveAuth(
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: () => void,
) {
  return onAuthStateChanged(auth, (user: User | null) => {
    if (user) {
      if (cachedAccessToken) {
        onAuthSuccess?.(user, cachedAccessToken);
      } else if (!isSigningIn) {
        cachedAccessToken = null;
        onAuthFailure?.();
      }
    } else {
      cachedAccessToken = null;
      onAuthFailure?.();
    }
  });
}

export async function signInWithGoogleDrive(): Promise<{
  user: User;
  accessToken: string;
}> {
  isSigningIn = true;
  try {
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Google Drive access token was not returned. Please grant Drive permission and retry.');
    }
    cachedAccessToken = credential.accessToken;
    return { user: result.user, accessToken: cachedAccessToken };
  } finally {
    isSigningIn = false;
  }
}

export function getCachedDriveToken(): string | null {
  return cachedAccessToken;
}

export function clearExpiredDriveToken(): void {
  cachedAccessToken = null;
}

export async function signOutGoogleDrive(): Promise<void> {
  cachedAccessToken = null;
  await auth.signOut();
}
