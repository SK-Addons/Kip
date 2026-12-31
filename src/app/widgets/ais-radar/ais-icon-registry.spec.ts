import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cwd } from 'node:process';
import { parseSvg } from '../../../test-helpers/icon-rules';
import type { ITheme } from '../../core/theme/theme.service';
import { ICON_URLS, resolveIconKey, resolveOwnShipIconDataUrl, resolveThemedIcon } from './ais-icon-registry';

const cargo = { mmsi: '366123456', type: 'vessel', aisShipTypeId: 70 };
const dark = { green: '#00d000', orange: '#ff9100' } as ITheme;
const night = { green: '#520000', orange: '#510000' } as ITheme;

const serveIconFiles = () =>
  vi.spyOn(globalThis, 'fetch').mockImplementation(async url => new Response(readFileSync(join(cwd(), 'src', String(url)), 'utf8')));
const svgOf = (dataUrl: string | null | undefined) => decodeURIComponent(dataUrl!.slice(dataUrl!.indexOf(',') + 1));

describe('AIS icons', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.advanceTimersByTime(60_000); // past the wait after a download that failed in another test
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('downloads an icon again after a failure, but not at once', async () => {
    const download = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('down', { status: 502 }));
    expect(await resolveThemedIcon(cargo, dark)).toBeNull();
    expect(await resolveThemedIcon(cargo, dark)).toBeNull();
    expect(download).toHaveBeenCalledTimes(1);

    download.mockResolvedValue(new Response('<svg viewBox="0 0 24 24"></svg>'));
    vi.advanceTimersByTime(60_000);
    expect((await resolveThemedIcon(cargo, dark))?.href).toContain('data:image/svg+xml');
    await resolveThemedIcon(cargo, dark);
    expect(download).toHaveBeenCalledTimes(2);
  });

  it('draws an icon in the colours of the theme, and again for another theme', async () => {
    serveIconFiles();
    const fishing = { ...cargo, aisShipTypeId: 30 };
    const drawn = async (theme: ITheme) => svgOf((await resolveThemedIcon(fishing, theme))?.href);

    expect(await drawn(dark)).toContain('--icon-stroke: #ff9100;');
    expect(await drawn(night)).toContain('--icon-stroke: #510000;');
    expect(await drawn(night)).not.toContain('--kip-');
    expect(svgOf(await resolveOwnShipIconDataUrl(night))).toContain('--icon-fill: #510000;');
  });

  it.each(['tanker', 'highspeed', 'unknown', 'mob'])('draws one wave around a %s at a low risk of collision, two at a high one, with room for them', async type => {
    serveIconFiles();
    const target = { tanker: { ...cargo, aisShipTypeId: 80 }, highspeed: { ...cargo, aisShipTypeId: 40 }, unknown: { mmsi: '1' }, mob: { ...cargo, mmsi: '972000001' } }[type]!;
    const theme = { aisRiskLow: '#aaaa00', aisRiskHigh: '#aa0000' } as ITheme;
    const waves = async (collisionRiskRating?: number, navState?: string) => {
      const icon = await resolveThemedIcon({ ...target, collisionRiskRating, navState }, theme);
      const svg = parseSvg(svgOf(icon?.href));
      return {
        color: svg.querySelector('.icon-waves')?.getAttribute('fill') ?? null,
        waves: svg.querySelectorAll('#icon-waves > [stroke="white"] > *').length / (svg.querySelectorAll('#icon-waves > :first-child > *').length || 1),
        size: svg.getAttribute('viewBox')?.split(' ')[2],
        room: icon?.room
      };
    };

    expect(await waves()).toEqual({ color: null, waves: 0, size: '24', room: 1 });
    expect(await waves(20_000)).toEqual({ color: '#aaaa00', waves: 1, size: '36', room: 1.5 });
    expect(await waves(1_000)).toEqual({ color: '#aa0000', waves: 2, size: '36', room: 1.5 });
    expect(await waves(1_000, 'moored')).toEqual({ color: null, waves: 0, size: '24', room: 1 });
  });

  it.each(Object.entries(ICON_URLS).filter(([key]) => key.startsWith('vessel/')))('%s gives its own shape to the waves', (_, url) => {
    const svg = parseSvg(readFileSync(join(cwd(), 'src', url), 'utf8'));
    expect(svg.querySelectorAll(':is(path, g)[fill="var(--icon-fill)"]')).toHaveLength(1);
  });

  it.each(Object.entries(ICON_URLS))('%s has its file, with no colour of its own but black', (_, url) => {
    const file = join(cwd(), 'src', url);
    expect(existsSync(file)).toBe(true);
    const own = readFileSync(file, 'utf8').replace(/var\(--kip-[^)]+\)/g, '').match(/#[0-9a-f]{6}\b/gi) ?? [];
    expect(own.filter(color => !/^#0[01]0[0-7]0[0-7]$/.test(color))).toEqual([]);
  });

  it.each([
    [{ mmsi: '972000001', type: 'vessel' }, 'beacon/mob'],
    [{ mmsi: '993672001', type: 'aton', atonTypeId: 20 }, 'aton/north-mark'],
    [{ mmsi: '993672001', type: 'aton' }, 'aton/unknown'],
    [cargo, 'vessel/cargo'],
    [{ mmsi: '1' }, 'vessel/unknown']
  ])('picks the icon of a target: %j', (target, key) => {
    expect(resolveIconKey(target)).toBe(key);
  });
});
