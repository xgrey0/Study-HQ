import type { Request } from 'express';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirebaseAppletConfig } from './config.ts';

export interface VerifiedUserContext {
  uid: string;
  email: string;
  idToken: string;
}

export class AuthError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export type TokenVerifier = (idToken: string) => Promise<{
  uid: string;
  email?: string;
  email_verified?: boolean;
}>;

function getDefaultFirebaseAuth() {
  const { projectId } = getFirebaseAppletConfig();
  const app = getApps().length > 0 ? getApp() : initializeApp({ projectId });
  return getAuth(app);
}

export async function defaultVerifyFirebaseToken(idToken: string) {
  const auth = getDefaultFirebaseAuth();
  // Verify JWT signature & expiry against Google public certs; do NOT pass checkRevoked=true (requires IAM)
  return auth.verifyIdToken(idToken);
}

export async function authenticateIdToken(
  rawToken: string,
  verifier: TokenVerifier = defaultVerifyFirebaseToken
): Promise<VerifiedUserContext> {
  const idToken = rawToken.trim();
  if (!idToken || idToken.length > 8192) {
    throw new AuthError(401, 'INVALID_TOKEN', 'Authentication token is missing or malformed.');
  }

  let decoded: { uid: string; email?: string; email_verified?: boolean };
  try {
    decoded = await verifier(idToken);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    throw new AuthError(
      401,
      'TOKEN_VERIFICATION_FAILED',
      `Your sign-in session could not be verified (${message}). Please sign in again.`
    );
  }

  if (!decoded.uid || !/^[a-zA-Z0-9_-]{1,128}$/.test(decoded.uid)) {
    throw new AuthError(401, 'INVALID_UID', 'Verified token did not contain a valid user ID.');
  }

  if (decoded.email_verified !== true) {
    throw new AuthError(
      403,
      'EMAIL_NOT_VERIFIED',
      'Email verification is required before the AI Assistant can access your cloud Study HQ records.'
    );
  }

  return {
    uid: decoded.uid,
    email: decoded.email || '',
    idToken,
  };
}

export async function authenticateRequest(
  req: Pick<Request, 'headers'>,
  verifier: TokenVerifier = defaultVerifyFirebaseToken
): Promise<VerifiedUserContext> {
  const authHeader = req.headers.authorization;
  if (!authHeader || typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) {
    throw new AuthError(401, 'UNAUTHORIZED', 'Sign in with your verified Study HQ account to use the AI Assistant.');
  }

  return authenticateIdToken(authHeader.slice('Bearer '.length), verifier);
}

export class SlidingWindowRateLimiter {
  private readonly maxRequests: number;
  private readonly windowMs: number;
  private readonly hits = new Map<string, number[]>();

  constructor(maxRequests = 24, windowMs = 60_000) {
    this.maxRequests = maxRequests;
    this.windowMs = windowMs;
  }

  check(uid: string, nowMs: number = Date.now()): { allowed: boolean; retryAfterSeconds: number } {
    const cutoff = nowMs - this.windowMs;
    const recent = (this.hits.get(uid) || []).filter((ts) => ts > cutoff);
    if (recent.length >= this.maxRequests) {
      const oldest = recent[0];
      const retryAfterMs = Math.max(1000, this.windowMs - (nowMs - oldest));
      this.hits.set(uid, recent);
      return { allowed: false, retryAfterSeconds: Math.ceil(retryAfterMs / 1000) };
    }
    recent.push(nowMs);
    this.hits.set(uid, recent);
    return { allowed: true, retryAfterSeconds: 0 };
  }
}
