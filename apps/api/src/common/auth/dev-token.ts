/**
 * Development tokens until SSO (OIDC) is wired. The token only names a user id,
 * so it must never be accepted outside development.
 */
const PREFIX = 'dev.';

export const issueDevToken = (userId: string): string =>
  PREFIX + Buffer.from(userId, 'utf8').toString('base64url');

export const readDevToken = (token: string): string | null =>
  token.startsWith(PREFIX) ? Buffer.from(token.slice(PREFIX.length), 'base64url').toString('utf8') : null;
