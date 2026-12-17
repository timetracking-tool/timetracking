import { MantineProvider } from '@mantine/core';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { theme } from '@/app/theme';

/** A phone-sized window that isn't running from the home screen. */
function stubPhone() {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('max-width'),
    media: query,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
}

/** Chromium's install event, with the outcome the person picks. */
function fireInstallEvent(outcome: 'accepted' | 'dismissed') {
  const event = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
    prompt: vi.fn(async () => {}),
    userChoice: Promise.resolve({ outcome }),
  });
  act(() => void window.dispatchEvent(event));
  return event;
}

/** Fresh module state, as on a new page load, on the given visit. */
async function load(visit: number) {
  localStorage.setItem('timetrax.visits', String(visit - 1));
  vi.resetModules();
  const install = await import('@/lib/install');
  const { InstallBanner } = await import('./InstallBanner');
  install.initInstall();
  render(
    <MantineProvider theme={theme}>
      <InstallBanner />
    </MantineProvider>,
  );
}

describe('Install banner', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    stubPhone();
  });

  it('waits for the second visit', async () => {
    await load(1);
    fireInstallEvent('accepted');
    expect(screen.queryByRole('region', { name: 'Install Timetrax' })).not.toBeInTheDocument();
  });

  it('opens the browser prompt and hides once installed', async () => {
    await load(2);
    expect(screen.queryByRole('region', { name: 'Install Timetrax' })).not.toBeInTheDocument();

    const event = fireInstallEvent('accepted');
    expect(event.defaultPrevented).toBe(true);
    await userEvent.click(screen.getByRole('button', { name: 'Install' }));
    expect(event.prompt).toHaveBeenCalledOnce();

    act(() => void window.dispatchEvent(new Event('appinstalled')));
    expect(screen.queryByRole('region', { name: 'Install Timetrax' })).not.toBeInTheDocument();
  });

  it('stays away after Not now', async () => {
    await load(2);
    fireInstallEvent('accepted');
    await userEvent.click(screen.getByRole('button', { name: 'Not now' }));
    expect(screen.queryByRole('region', { name: 'Install Timetrax' })).not.toBeInTheDocument();
    expect(localStorage.getItem('timetrax.installDismissed')).toBe('1');
  });

  it('treats declining the browser prompt as Not now', async () => {
    await load(2);
    fireInstallEvent('dismissed');
    await userEvent.click(screen.getByRole('button', { name: 'Install' }));
    expect(screen.queryByRole('region', { name: 'Install Timetrax' })).not.toBeInTheDocument();
    expect(localStorage.getItem('timetrax.installDismissed')).toBe('1');
  });
});
