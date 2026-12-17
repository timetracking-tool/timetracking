/** Install prompt (§7.9): offered on phones from the second visit, until installed or dismissed. */

const VISITS_KEY = 'timetrax.visits';
const COUNTED_KEY = 'timetrax.visitCounted';
const DISMISSED_KEY = 'timetrax.installDismissed';

/** Chromium's install event; not in the DOM typings. */
export interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let deferred: BeforeInstallPromptEvent | null = null;
let installed = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export const installState = {
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  /** The saved Android/Chromium prompt, if the browser offered one. */
  deferredPrompt: () => deferred,
  installed: () => installed,
};

/** Call once at startup: counts the visit and catches the install event, which can fire before React mounts. */
export function initInstall(win: Window = window) {
  try {
    if (!win.sessionStorage.getItem(COUNTED_KEY)) {
      win.sessionStorage.setItem(COUNTED_KEY, '1');
      win.localStorage.setItem(VISITS_KEY, String(visitCount(win) + 1));
    }
  } catch {
    // Storage blocked (private mode): no prompt.
  }
  win.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferred = e as BeforeInstallPromptEvent;
    emit();
  });
  win.addEventListener('appinstalled', () => {
    deferred = null;
    installed = true;
    emit();
  });
}

export function visitCount(win: Window = window) {
  return Number(win.localStorage.getItem(VISITS_KEY)) || 0;
}

export function isDismissed(win: Window = window) {
  return win.localStorage.getItem(DISMISSED_KEY) === '1';
}

export function dismissInstall(win: Window = window) {
  win.localStorage.setItem(DISMISSED_KEY, '1');
  emit();
}

/** Already running from the home screen. */
export function isStandalone(win: Window = window) {
  return win.matchMedia('(display-mode: standalone)').matches || (win.navigator as { standalone?: boolean }).standalone === true;
}

/** iPhone and iPad (iPadOS reports itself as a Mac with touch). No install event there: Share → Add to Home Screen. */
export function isIos(nav: Navigator = navigator) {
  return /iphone|ipad|ipod/i.test(nav.userAgent) || (/macintosh/i.test(nav.userAgent) && nav.maxTouchPoints > 1);
}

export type InstallOffer = 'prompt' | 'ios' | null;

/** Which install offer to show, if any. */
export function installOffer({
  phone,
  visits,
  dismissed,
  standalone,
  installed,
  hasPrompt,
  ios,
}: {
  phone: boolean;
  visits: number;
  dismissed: boolean;
  standalone: boolean;
  installed: boolean;
  hasPrompt: boolean;
  ios: boolean;
}): InstallOffer {
  if (!phone || visits < 2 || dismissed || standalone || installed) return null;
  if (hasPrompt) return 'prompt';
  if (ios) return 'ios';
  return null;
}
