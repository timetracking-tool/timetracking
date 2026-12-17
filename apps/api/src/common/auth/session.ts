import { createHmac, timingSafeEqual } from 'node:crypto';

/**
 * Signed values for cookies: the session (who is signed in) and the short-lived
 * Google sign-in state. HMAC-SHA256 with SESSION_SECRET; the browser can't read
 * the cookies (httpOnly) or change them without breaking the signature.
 */

export const SESSION_COOKIE = 'tt_session';
export const GOOGLE_STATE_COOKIE = 'tt_google';

const DEV_SECRET = 'timetrax-development-only-secret';

export const isProduction = () => process.env.NODE_ENV === 'production';

/** Sign-in as a sample user: always in development; in production only for a demo (DEMO_LOGIN=true, sample data). */
export const devLoginEnabled = () => !isProduction() || process.env.DEMO_LOGIN === 'true';

function secret(): string {
  const value = process.env.SESSION_SECRET;
  if (value && value.length >= 32) return value;
  if (isProduction()) throw new Error('SESSION_SECRET (32+ characters) is required in production.');
  return DEV_SECRET;
}

/** Throws at startup in production when SESSION_SECRET is missing, or when demo sign-in would expose exported company data. */
export function assertSessionSecret() {
  secret();
  if (isProduction() && process.env.DEMO_LOGIN === 'true' && process.env.SEED_EXPORT_DIR?.trim()) {
    throw new Error('DEMO_LOGIN only runs on sample data: remove SEED_EXPORT_DIR.');
  }
}

const mac = (data: string) => createHmac('sha256', secret()).update(data).digest('base64url');

export function sign(payload: object): string {
  const data = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  return `${data}.${mac(data)}`;
}

/** The payload, or null when the value is malformed, tampered with or past `exp` (epoch seconds). */
export function unsign<T extends { exp: number }>(value: string | undefined, now = Date.now()): T | null {
  if (!value) return null;
  const [data, sig, extra] = value.split('.');
  if (!data || !sig || extra !== undefined) return null;
  const expected = Buffer.from(mac(data));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  try {
    const payload = JSON.parse(Buffer.from(data, 'base64url').toString('utf8')) as T;
    return typeof payload.exp === 'number' && payload.exp * 1000 > now ? payload : null;
  } catch {
    return null;
  }
}

export interface Session {
  /** UserMaster.usr_ID */
  sub: string;
  exp: number;
}

export const sessionHours = () => Number(process.env.SESSION_HOURS) || 12;

export const issueSession = (userId: string, now = Date.now()): string =>
  sign({ sub: userId, exp: Math.floor(now / 1000) + sessionHours() * 3600 } satisfies Session);

export const readSession = (value: string | undefined): string | null => unsign<Session>(value)?.sub ?? null;

export function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of (header ?? '').split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    const name = part.slice(0, i).trim();
    if (!name || name in out) continue;
    try {
      out[name] = decodeURIComponent(part.slice(i + 1).trim());
    } catch {
      // Ignore cookies that aren't valid URI encoding.
    }
  }
  return out;
}
