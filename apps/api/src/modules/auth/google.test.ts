import { describe, expect, it } from 'vitest';
import { issueSession, parseCookies, readSession, sign, unsign } from '../../common/auth/session';
import { authorizeUrl, exchangeCode, googleConfig, GoogleSignInError, newPendingSignIn, safeReturnTo, verifiedEmail } from './google';

const cfg = googleConfig({ GOOGLE_CLIENT_ID: 'client-1', GOOGLE_CLIENT_SECRET: 'secret', GOOGLE_ALLOWED_DOMAINS: 'Example.com, example.org' })!;
const now = Date.UTC(2026, 0, 5, 9);

const idToken = (claims: Record<string, unknown>) =>
  ['e30', Buffer.from(JSON.stringify(claims)).toString('base64url'), 'sig'].join('.');
const good = {
  iss: 'https://accounts.google.com',
  aud: 'client-1',
  exp: now / 1000 + 300,
  nonce: 'n1',
  email: 'Person@Example.com',
  email_verified: true,
  hd: 'example.com',
};
const reason = (fn: () => unknown) => {
  try {
    fn();
  } catch (e) {
    return e instanceof GoogleSignInError ? e.reason : 'other';
  }
  return 'ok';
};

describe('googleConfig', () => {
  it('is off until id, secret and domains are all set', () => {
    expect(googleConfig({ GOOGLE_CLIENT_ID: 'a', GOOGLE_CLIENT_SECRET: 'b' })).toBeNull();
    expect(cfg.domains).toEqual(['example.com', 'example.org']);
    expect(cfg.redirectUri).toBe('http://localhost:5173/api/auth/google/callback');
  });
});

describe('verifiedEmail', () => {
  it('returns the lower-cased email for a valid token', () => {
    expect(verifiedEmail(cfg, idToken(good), 'n1', now)).toBe('person@example.com');
  });

  it.each([
    ['wrong issuer', { iss: 'https://evil.example' }, 'failed'],
    ['wrong audience', { aud: 'other' }, 'failed'],
    ['expired', { exp: now / 1000 - 1 }, 'failed'],
    ['nonce mismatch', { nonce: 'n2' }, 'failed'],
    ['personal Gmail (no hd)', { hd: undefined }, 'domain'],
    ['other Workspace', { hd: 'other.com' }, 'domain'],
    ['unverified email', { email_verified: false }, 'failed'],
  ])('refuses %s', (_, patch, expected) => {
    expect(reason(() => verifiedEmail(cfg, idToken({ ...good, ...patch }), 'n1', now))).toBe(expected);
  });

  it('refuses garbage', () => {
    expect(reason(() => verifiedEmail(cfg, 'not-a-jwt', 'n1', now))).toBe('failed');
  });
});

describe('authorizeUrl', () => {
  it('sends state, nonce and a PKCE challenge, never the verifier', () => {
    const p = newPendingSignIn('/time');
    const url = new URL(authorizeUrl(cfg, p));
    expect(url.searchParams.get('state')).toBe(p.state);
    expect(url.searchParams.get('nonce')).toBe(p.nonce);
    expect(url.searchParams.get('code_challenge_method')).toBe('S256');
    expect(url.toString()).not.toContain(p.verifier);
    // Two domains: no hd hint.
    expect(url.searchParams.has('hd')).toBe(false);
  });
});

describe('exchangeCode', () => {
  it('posts the code with the secret and verifier', async () => {
    let body = '';
    const fake = (async (_url: string, init: RequestInit) => {
      body = String(init.body);
      return new Response(JSON.stringify({ id_token: 'tok' }), { status: 200 });
    }) as typeof fetch;
    await expect(exchangeCode(cfg, 'code-1', 'ver-1', fake)).resolves.toBe('tok');
    expect(body).toContain('code_verifier=ver-1');
    expect(body).toContain('client_secret=secret');
  });

  it('fails on an error response', async () => {
    const fake = (async () => new Response(JSON.stringify({ error: 'invalid_grant' }), { status: 400 })) as unknown as typeof fetch;
    await expect(exchangeCode(cfg, 'c', 'v', fake)).rejects.toBeInstanceOf(GoogleSignInError);
  });
});

describe('safeReturnTo', () => {
  it.each([
    ['/time/2026-01-05', '/time/2026-01-05'],
    [undefined, '/'],
    ['https://evil.example', '/'],
    ['//evil.example', '/'],
    ['/\\evil.example', '/'],
    ['/signin', '/'],
  ])('%s → %s', (input, expected) => expect(safeReturnTo(input)).toBe(expected));
});

describe('session', () => {
  it('round-trips the user id', () => {
    expect(readSession(issueSession('res01'))).toBe('res01');
  });

  it('rejects tampered and expired values', () => {
    const value = issueSession('res01');
    const [data, sig] = value.split('.');
    const forged = Buffer.from(JSON.stringify({ sub: 'admin1', exp: 9e9 })).toString('base64url');
    expect(readSession(`${forged}.${sig}`)).toBeNull();
    expect(readSession(`${data}.x${sig}`)).toBeNull();
    expect(unsign(sign({ exp: now / 1000 - 1 }), now)).toBeNull();
    expect(readSession(undefined)).toBeNull();
  });

  it('parses cookie headers', () => {
    expect(parseCookies('a=1; tt_session=x.y%3D; b')).toEqual({ a: '1', tt_session: 'x.y=' });
  });
});
