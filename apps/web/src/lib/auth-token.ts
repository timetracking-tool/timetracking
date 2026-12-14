/**
 * Holds the development sign-in token. With SSO this moves to oidc-client-ts and
 * stays in memory only (frontend-design §7.7); sessionStorage keeps dev logins across reloads.
 */
const KEY = 'timetrax.devToken';
const listeners = new Set<(reason?: string) => void>();

export const getToken = (): string | null => sessionStorage.getItem(KEY);

export function setToken(token: string) {
  sessionStorage.setItem(KEY, token);
}

export function signOutLocally(reason?: string) {
  sessionStorage.removeItem(KEY);
  listeners.forEach((l) => l(reason));
}

export function onSignedOut(listener: (reason?: string) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
