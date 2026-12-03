import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { STORMWATCH_HUB_URL } from '../../games/last-rune/stormwatch/config';
import { connectFor, currentConnect, readHubUrl } from './connect.mjs';

describe('desktop connect list (the shell may reach only the Stormwatch hub)', () => {
  it('package.json matches the hub URL (run node scripts/desktop/connect.mjs after changing it)', () => {
    const pkg = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8'));
    expect(currentConnect(pkg)).toEqual(connectFor(STORMWATCH_HUB_URL));
  });
  it('reads the URL from config.ts the way the script does', () => {
    const src = readFileSync(
      new URL('../../games/last-rune/stormwatch/config.ts', import.meta.url),
      'utf8',
    );
    expect(readHubUrl(src)).toBe(STORMWATCH_HUB_URL);
    expect(
      readHubUrl("export const STORMWATCH_HUB_URL: string | null = 'https://hub.example/x';"),
    ).toBe('https://hub.example/x');
  });
  it('no hub: nothing; a hub: its exact origin; http or a relative path: refused', () => {
    expect(connectFor(null)).toEqual([]);
    expect(connectFor('https://hub.example.com/api/')).toEqual(['https://hub.example.com']);
    expect(connectFor('https://hub.example.com:8443')).toEqual(['https://hub.example.com:8443']);
    expect(() => connectFor('http://hub.example.com')).toThrow(/https/);
    expect(() => connectFor('/.proxy/stormwatch')).toThrow(/absolute/);
  });
});
