import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cwd } from 'node:process';
import { describe, expect, it } from 'vitest';
import { iconProblems, parseSvg } from '../../test-helpers/icon-rules';

// Keeps the icons of KIP's screens and of the dashboards uniform. Their rules: docs/app-styling.md, "Icons".

/** The one icon with a colour of its own: the red of an alarm, darker for its letters to be read. */
const SOS_RED = 'color-mix(in srgb, var(--kip-zone-alarm-color) 70%, black)';

const set = parseSvg(readFileSync(join(cwd(), 'src/assets/svg/icons.svg'), 'utf-8'));
const ICONS = [...set.querySelectorAll('svg')].map(icon => ({ name: icon.id, icon }));

const problemsOf = (icon: Element) => iconProblems(icon, {
  accent: icon.id.startsWith('dashboard-') ? 'var(--mat-sys-tertiary)' : 'var(--mat-sys-primary)',
  exception: icon.id === 'dashboard-sos' ? SOS_RED : undefined,
  twoTones: false,
  masks: false
});

describe('Icons of the screens and the dashboards', () => {
  it('has icons, each with its own name', () => {
    const names = ICONS.map(({ name }) => name);

    expect(names).toContain('dashboard-sos');
    expect(names.every(name => name)).toBe(true);
    expect(new Set(names).size).toBe(names.length);
  });

  it.each(ICONS)('$name has a standard icon', ({ icon }) => {
    expect(problemsOf(icon)).toEqual([]);
  });

  it.each([
    ['the background painted in a hole', '<path fill="var(--mat-sys-surface-container)" />', 'colour not allowed: var(--mat-sys-surface-container)'],
    ['the accent of the other icons', '<path fill="var(--mat-sys-primary)" />', 'colour not allowed: var(--mat-sys-primary)'],
    ['a text', '<text fill="currentColor">9.8</text>', 'element not allowed: text'],
    ['a mask', '<mask><path fill="white" /></mask>', 'element not allowed: mask'],
    ['an id inside', '<path id="hull" fill="currentColor" />', 'an id inside the icon']
  ])('refuses %s', (_case, content, problem) => {
    const icon = parseSvg(`<svg id="dashboard-test" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1">${content}</svg>`);

    expect(problemsOf(icon)).toContain(problem);
  });
});
