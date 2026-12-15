/** The session lives in an httpOnly cookie the app can't read; the API client reports 401s here. */
const listeners = new Set<() => void>();

export const notifyUnauthorized = () => listeners.forEach((l) => l());

export function onUnauthorized(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
