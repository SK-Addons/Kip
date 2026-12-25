import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PluginConfigClientService } from './plugin-config-client.service';
import { turnOnPlugins } from './turn-on-plugins';

describe('turnOnPlugins', () => {
  const client = { enablePlugins: vi.fn(), getPluginStates: vi.fn() };
  const run = (options = {}) => turnOnPlugins(client as unknown as PluginConfigClientService, ['signalk-racer'], options);

  beforeEach(() => {
    vi.useFakeTimers();
    client.enablePlugins.mockReset().mockResolvedValue([]);
    client.getPluginStates.mockReset();
  });
  afterEach(() => vi.useRealTimers());

  it('enables the plugins, then waits until the server reports them on', async () => {
    const onEnabled = vi.fn();
    client.getPluginStates.mockResolvedValueOnce(new Map([['signalk-racer', false]])).mockResolvedValue(new Map([['signalk-racer', true]]));

    const result = run({ onEnabled });
    await vi.advanceTimersByTimeAsync(1000);

    expect(await result).toEqual({ started: true });
    expect(onEnabled).toHaveBeenCalledTimes(1);
  });

  it('gives the plugins that could not be enabled, without waiting', async () => {
    client.enablePlugins.mockResolvedValue(['signalk-racer']);

    expect(await run()).toEqual({ failed: ['signalk-racer'] });
    expect(client.getPluginStates).not.toHaveBeenCalled();
  });

  it('gives up after about 10 s, or as soon as the caller is gone', async () => {
    client.getPluginStates.mockResolvedValue(new Map([['signalk-racer', false]]));

    const late = run();
    await vi.advanceTimersByTimeAsync(10000);
    expect(await late).toEqual({ started: false });
    expect(client.getPluginStates).toHaveBeenCalledTimes(10);

    client.getPluginStates.mockClear();
    expect(await run({ cancelled: () => true })).toEqual({ started: false });
    expect(client.getPluginStates).not.toHaveBeenCalled();
  });
});
