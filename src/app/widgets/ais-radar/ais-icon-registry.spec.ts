import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resolveIconKey, resolveThemedIconDataUrl } from './ais-icon-registry';

const cargo = { mmsi: '366123456', type: 'vessel', aisShipTypeId: 70 };

describe('AIS icons', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('downloads an icon again after a failure, but not at once', async () => {
    const download = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('down', { status: 502 }));
    expect(await resolveThemedIconDataUrl(cargo)).toBeNull();
    expect(await resolveThemedIconDataUrl(cargo)).toBeNull();
    expect(download).toHaveBeenCalledTimes(1);

    download.mockResolvedValue(new Response('<svg viewBox="0 0 24 24"></svg>'));
    vi.advanceTimersByTime(60_000);
    expect(await resolveThemedIconDataUrl(cargo)).toContain('data:image/svg+xml');
    await resolveThemedIconDataUrl(cargo);
    expect(download).toHaveBeenCalledTimes(2);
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
