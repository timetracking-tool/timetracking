import { createHash, randomBytes } from 'node:crypto';

/**
 * Google Workspace sign-in (OpenID Connect, authorization code + PKCE).
 * The API does the code exchange so the client secret never reaches the browser.
 */

const AUTHORIZE_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const ISSUERS = new Set(['https://accounts.google.com', 'accounts.google.com']);

export interface GoogleConfig {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  /** Workspace domains (the `hd` claim) allowed to sign in. */
  domains: string[];
}

/** Null unless client id, secret and allowed domains are all set. */
export function googleConfig(env: NodeJS.ProcessEnv = process.env): GoogleConfig | null {
  const domains = (env.GOOGLE_ALLOWED_DOMAINS ?? '')
    .split(',')
    .map((d) => d.trim().toLowerCase())
    .filter(Boolean);
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET || !domains.length) return null;
  return {
    clientId: env.GOOGLE_CLIENT_ID,
    clientSecret: env.GOOGLE_CLIENT_SECRET,
    redirectUri: env.GOOGLE_REDIRECT_URI || 'http://localhost:5173/api/auth/google/callback',
    domains,
  };
}

/** What the browser carries between start and callback, in a signed cookie. */
export interface PendingSignIn {
  state: string;
  nonce: string;
  verifier: string;
  returnTo: string;
  exp: number;
}

export function newPendingSignIn(returnTo: string | undefined, now = Date.now()): PendingSignIn {
  const random = () => randomBytes(32).toString('base64url');
  return { state: random(), nonce: random(), verifier: random(), returnTo: safeReturnTo(returnTo), exp: Math.floor(now / 1000) + 600 };
}

/** Only same-site paths, so the callback can't be used to send people elsewhere. */
export function safeReturnTo(value: string | undefined): string {
  return value && value.startsWith('/') && !value.startsWith('//') && !value.startsWith('/\\') && !value.startsWith('/signin') ? value : '/';
}

export function authorizeUrl(cfg: GoogleConfig, p: PendingSignIn): string {
  const url = new URL(AUTHORIZE_URL);
  url.search = new URLSearchParams({
    client_id: cfg.clientId,
    redirect_uri: cfg.redirectUri,
    response_type: 'code',
    scope: 'openid email profile',
    state: p.state,
    nonce: p.nonce,
    code_challenge: createHash('sha256').update(p.verifier).digest('base64url'),
    code_challenge_method: 'S256',
    // A hint for the account chooser; the hd claim is still checked on return.
    ...(cfg.domains.length === 1 ? { hd: cfg.domains[0]! } : {}),
  }).toString();
  return url.toString();
}

export type SignInFailure = 'cancelled' | 'failed' | 'domain' | 'not-set-up' | 'ended' | 'duplicate';

export class GoogleSignInError extends Error {
  constructor(
    readonly reason: SignInFailure,
    detail: string,
  ) {
    super(detail);
  }
}

/** Exchanges the code for an ID token at Google's token endpoint. */
export async function exchangeCode(cfg: GoogleConfig, code: string, verifier: string, fetchImpl: typeof fetch = fetch): Promise<string> {
  const res = await fetchImpl(TOKEN_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: cfg.clientId,
      client_secret: cfg.clientSecret,
      redirect_uri: cfg.redirectUri,
      grant_type: 'authorization_code',
      code_verifier: verifier,
    }),
  });
  const body = (await res.json().catch(() => ({}))) as { id_token?: string; error?: string };
  if (!res.ok || !body.id_token) throw new GoogleSignInError('failed', `Token exchange failed: ${body.error ?? res.status}`);
  return body.id_token;
}

interface IdClaims {
  iss?: string;
  aud?: string | string[];
  exp?: number;
  nonce?: string;
  email?: string;
  email_verified?: boolean;
  hd?: string;
}

/**
 * Checks the ID token and returns the verified email.
 * The token came straight from Google's token endpoint over TLS, so the signature
 * check is not needed (OpenID Connect Core 3.1.3.7, step 6); the claims still are.
 */
export function verifiedEmail(cfg: GoogleConfig, idToken: string, nonce: string, now = Date.now()): string {
  let claims: IdClaims;
  try {
    claims = JSON.parse(Buffer.from(idToken.split('.')[1] ?? '', 'base64url').toString('utf8')) as IdClaims;
  } catch {
    throw new GoogleSignInError('failed', 'ID token is not readable.');
  }
  const audiences = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (!claims.iss || !ISSUERS.has(claims.iss)) throw new GoogleSignInError('failed', 'Wrong issuer.');
  if (!audiences.includes(cfg.clientId)) throw new GoogleSignInError('failed', 'Wrong audience.');
  if (!claims.exp || claims.exp * 1000 <= now) throw new GoogleSignInError('failed', 'ID token expired.');
  if (claims.nonce !== nonce) throw new GoogleSignInError('failed', 'Nonce mismatch.');
  if (!claims.hd || !cfg.domains.includes(claims.hd.toLowerCase())) throw new GoogleSignInError('domain', 'Not a company Google account.');
  if (!claims.email || claims.email_verified !== true) throw new GoogleSignInError('failed', 'Email not verified.');
  return claims.email.trim().toLowerCase();
}
