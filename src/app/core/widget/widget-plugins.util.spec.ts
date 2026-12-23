import { describe, expect, it } from 'vitest';
import { blockingPlugins } from './widget-plugins.util';

describe('blockingPlugins', () => {
  const none = { required: [], anyOf: [] };

  it('gives none for a widget that needs no plugin', () => {
    expect(blockingPlugins({ requiredPlugins: [] }, null)).toEqual(none);
  });

  it('gives each required plugin that is not enabled, once', () => {
    const states = new Map([['tracks', true], ['freeboard-sk', false]]);

    expect(blockingPlugins({ requiredPlugins: ['tracks', 'freeboard-sk', 'missing', 'freeboard-sk'] }, states))
      .toEqual({ required: ['freeboard-sk', 'missing'], anyOf: [] });
  });

  it('gives all the required plugins when the server does not say which it has', () => {
    expect(blockingPlugins({ requiredPlugins: ['tracks'], anyOfPlugins: ['autopilot'] }, null)).toEqual({ required: ['tracks'], anyOf: [] });
  });

  it.each([
    ['one is enabled', [['autopilot', false], ['pypilot', true]], []],
    ['none is installed', [], []],
    ['those installed are disabled', [['autopilot', false]], ['autopilot']]
  ] as [string, [string, boolean][], string[]][])('for plugins of which one is enough, when %s', (_case, states, anyOf) => {
    expect(blockingPlugins({ requiredPlugins: [], anyOfPlugins: ['autopilot', 'pypilot'] }, new Map(states))).toEqual({ required: [], anyOf });
  });
});
