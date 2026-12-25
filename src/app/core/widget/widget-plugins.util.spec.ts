import { describe, expect, it } from 'vitest';
import { pluginsMet } from './widget-plugins.util';

describe('pluginsMet', () => {
  const states = new Map([['tracks', true], ['freeboard-sk', false], ['autopilot', false], ['pypilot', true]]);

  it('needs every required plugin on', () => {
    expect(pluginsMet({ requiredPlugins: ['tracks'] }, states)).toBe(true);
    expect(pluginsMet({ requiredPlugins: ['tracks', 'freeboard-sk'] }, states)).toBe(false);
    expect(pluginsMet({ requiredPlugins: ['missing'] }, states)).toBe(false);
  });

  it('needs one any-of plugin on, installed or not', () => {
    expect(pluginsMet({ anyOfPlugins: ['autopilot', 'pypilot'] }, states)).toBe(true);
    expect(pluginsMet({ anyOfPlugins: ['autopilot'] }, states)).toBe(false);
    expect(pluginsMet({ anyOfPlugins: ['missing'] }, states)).toBe(false);
  });

  it('takes no plugin as on when the server did not say, and a widget without plugins as met', () => {
    expect(pluginsMet({ requiredPlugins: ['tracks'] }, null)).toBe(false);
    expect(pluginsMet({}, null)).toBe(true);
  });
});
