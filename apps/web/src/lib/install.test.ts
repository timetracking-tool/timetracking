import { beforeEach, describe, expect, it, vi } from 'vitest';
import { installOffer, isIos } from './install';

const base = { phone: true, visits: 2, dismissed: false, standalone: false, installed: false, hasPrompt: true, ios: false };

describe('installOffer', () => {
  it('offers the browser prompt on a phone from the second visit', () => {
    expect(installOffer(base)).toBe('prompt');
    expect(installOffer({ ...base, visits: 1 })).toBeNull();
  });

  it('shows the Add to Home Screen note on iOS, which has no prompt', () => {
    expect(installOffer({ ...base, hasPrompt: false, ios: true })).toBe('ios');
    expect(installOffer({ ...base, hasPrompt: false, ios: false })).toBeNull();
  });

  it('stays hidden on desktop, once dismissed, and once installed', () => {
    expect(installOffer({ ...base, phone: false })).toBeNull();
    expect(installOffer({ ...base, dismissed: true })).toBeNull();
    expect(installOffer({ ...base, standalone: true })).toBeNull();
    expect(installOffer({ ...base, installed: true })).toBeNull();
  });
});

describe('isIos', () => {
  const nav = (userAgent: string, maxTouchPoints = 0) => ({ userAgent, maxTouchPoints }) as Navigator;

  it('detects iPhone and iPadOS, not Android or a Mac', () => {
    expect(isIos(nav('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)'))).toBe(true);
    expect(isIos(nav('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 5))).toBe(true);
    expect(isIos(nav('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)'))).toBe(false);
    expect(isIos(nav('Mozilla/5.0 (Linux; Android 15; Pixel 9)', 5))).toBe(false);
  });
});

describe('visit counting', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    vi.resetModules();
  });

  it('counts one visit per browser session', async () => {
    const { initInstall, visitCount } = await import('./install');
    initInstall();
    initInstall();
    expect(visitCount()).toBe(1);

    sessionStorage.clear(); // a new session
    initInstall();
    expect(visitCount()).toBe(2);
  });
});
