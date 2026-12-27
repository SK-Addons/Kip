import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, normalizeSettings, settingPath, settingsOf } from './config-settings';

describe('config settings', () => {
  it('gives the defaults for a configuration that has no settings', () => {
    expect(settingsOf(null, null)).toEqual(DEFAULT_SETTINGS);
  });

  it('keeps the saved settings and the theme, and fills in the missing ones', () => {
    const settings = settingsOf({ configVersion: 13, autoNightMode: true, nightModeBrightness: 0.4 } as never, { themeName: 'night' });

    expect(settings).toMatchObject({ autoNightMode: true, nightModeBrightness: 0.4, themeName: 'night' });
    expect(settings.splitShellWidth).toBe(DEFAULT_SETTINGS.splitShellWidth);
  });

  it('counts an invalid value as missing', () => {
    const settings = normalizeSettings({ autoNightMode: 'yes', splitShellSide: 'top', historyProvider: 'other', widgetTitleSize: 'huge' });

    expect(settings.autoNightMode).toBe(DEFAULT_SETTINGS.autoNightMode);
    expect(settings.splitShellSide).toBe(DEFAULT_SETTINGS.splitShellSide);
    expect(settings.historyProvider).toBe('kip');
    expect(settings.widgetTitleSize).toBeUndefined();
  });

  it('brings a value out of bounds back within them', () => {
    expect(normalizeSettings({ splitShellWidth: 2, nightModeBrightness: -1 })).toMatchObject({ splitShellWidth: 0.9, nightModeBrightness: 0.05 });
  });

  it('never loads a night brightness so dark that its slider cannot be found again', () => {
    expect(settingsOf({ configVersion: 13, nightModeBrightness: 0 } as never, null).nightModeBrightness).toBe(0.05);
  });

  it('changes only what it is given', () => {
    const base = { ...DEFAULT_SETTINGS, splitShellSide: 'right' as const };

    expect(normalizeSettings({ redNightMode: true }, base)).toEqual({ ...base, redNightMode: true });
  });

  it('saves the theme apart from the other settings', () => {
    expect(settingPath('themeName')).toBe('/theme/themeName');
    expect(settingPath('splitShellWidth')).toBe('/app/splitShellWidth');
  });
});
