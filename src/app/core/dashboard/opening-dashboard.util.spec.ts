import { describe, expect, it } from 'vitest';
import { openingDashboard } from './opening-dashboard.util';

const DASHBOARDS = [{ id: 'first' }, { id: 'second' }];

describe('openingDashboard', () => {
  it.each([
    ['', 'first'],
    ['/', 'first'],
    ['/dashboard/1', 'second'],
    ['/chartplotter/1', 'second'],
    ['/dashboard/1?kiosk=true', 'second']
  ])('gives the dashboard of the address "%s"', (path, id) => {
    expect(openingDashboard(path, DASHBOARDS)?.id).toBe(id);
  });

  it.each(['/dashboard', '/dashboard/9', '/dashboard/-1', '/dashboard/abc'])('gives the first one when "%s" does not exist', path => {
    expect(openingDashboard(path, DASHBOARDS)?.id).toBe('first');
  });

  it('gives none for another page, or without dashboards', () => {
    expect(openingDashboard('/options/units', DASHBOARDS)).toBeUndefined();
    expect(openingDashboard('/dashboard/0', [])).toBeUndefined();
  });
});
