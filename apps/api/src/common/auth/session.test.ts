import { afterEach, describe, expect, it } from 'vitest';
import { assertSessionSecret, devLoginEnabled } from './session';

describe('demo sign-in', () => {
  const saved = { ...process.env };
  afterEach(() => {
    process.env = { ...saved };
  });
  const prod = (extra: Record<string, string> = {}) => {
    process.env = { ...saved, NODE_ENV: 'production', SESSION_SECRET: 'x'.repeat(32), ...extra };
    delete process.env.DEMO_LOGIN;
    delete process.env.SEED_EXPORT_DIR;
    Object.assign(process.env, extra);
  };

  it('is on in development and off in production unless DEMO_LOGIN=true', () => {
    process.env.NODE_ENV = 'development';
    expect(devLoginEnabled()).toBe(true);
    prod();
    expect(devLoginEnabled()).toBe(false);
    prod({ DEMO_LOGIN: 'true' });
    expect(devLoginEnabled()).toBe(true);
  });

  it('refuses to start a demo on exported company data', () => {
    prod({ DEMO_LOGIN: 'true', SEED_EXPORT_DIR: '../../db' });
    expect(() => assertSessionSecret()).toThrow('DEMO_LOGIN only runs on sample data');
    prod({ DEMO_LOGIN: 'true' });
    expect(() => assertSessionSecret()).not.toThrow();
  });
});
