import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { WidgetWithPluginStatus } from '../../../core/widget/widget.service';
import { ensureTestIconsReady } from '../../../../test-helpers/icon-test-utils';
import { WidgetListCardComponent } from './widget-list-card.component';

const WIDGET = {
  selector: 'dashboard-dashboard', name: 'Racer Line', description: 'Start line', category: 'Racing',
  isDependencyValid: true, pluginsStatus: [], verdict: null
} as unknown as WidgetWithPluginStatus;

describe('WidgetListCardComponent', () => {
  let fixture: ComponentFixture<WidgetListCardComponent>;

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [WidgetListCardComponent] });
    ensureTestIconsReady();
    fixture = TestBed.createComponent(WidgetListCardComponent);
  });

  const show = (widget: Partial<WidgetWithPluginStatus>): HTMLElement => {
    fixture.componentRef.setInput('widget', { ...WIDGET, ...widget });
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  };
  const rows = (element: HTMLElement) => [...element.querySelectorAll('.plugins > span')].map(cell => cell.textContent?.trim());

  it('shows the name and the description, whole in its title', () => {
    const element = show({});

    expect(element.querySelector('.name')?.textContent).toBe('Racer Line');
    expect(element.querySelector('.description')?.getAttribute('title')).toBe('Start line');
    expect(element.querySelector('.plugins')).toBeNull();
  });

  it('sums up in one line the plugins that are all on', () => {
    const element = show({ pluginsStatus: [{ name: 'signalk-racer', required: true, state: 'on' }, { name: 'derived-data', required: true, state: 'on' }] });

    expect(rows(element)).toEqual(['Needs', '2 plugins', 'All on']);
    expect(element.querySelector('.plugin')?.getAttribute('title')).toBe('signalk-racer, derived-data');
  });

  it('lists each plugin with its state while one is not on', () => {
    const element = show({ pluginsStatus: [{ name: 'signalk-racer', required: true, state: 'off' }, { name: 'derived-data', required: true, state: 'missing' }] });

    expect(rows(element)).toEqual(['Needs', 'signalk-racer', 'Off', '', 'derived-data', 'Not installed']);
  });

  it('D16 fades a widget that cannot be chosen, and says why, with a lock when only an admin can fix it', () => {
    const element = show({
      isDependencyValid: false, pluginsStatus: [{ name: 'signalk-racer', required: true, state: 'off' }],
      verdict: { text: 'An admin must turn on signalk-racer.', kind: 'locked' }
    });

    expect(element.classList).toContain('blocked');
    expect(element.querySelector('.head')?.getAttribute('aria-disabled')).toBe('true');
    expect(element.querySelector('.verdict')?.textContent).toContain('An admin must turn on signalk-racer.');
    expect(element.querySelector('.verdict mat-icon')?.textContent).toBe('lock');
  });

  it('gives nothing when a widget that cannot be chosen is pressed', () => {
    const chosen = vi.fn();
    const element = show({ isDependencyValid: false, verdict: { text: 'An admin must install anchoralarm.', kind: 'locked' } });
    fixture.componentInstance.chosen.subscribe(chosen);

    element.click();

    expect(chosen).not.toHaveBeenCalled();
  });

  it('tells when it is chosen, from its button or anywhere on it, once a press', () => {
    const chosen = vi.fn();
    const element = show({});
    fixture.componentInstance.chosen.subscribe(chosen);

    element.querySelector<HTMLButtonElement>('.head')!.click();
    element.querySelector<HTMLElement>('.description')!.click();

    expect(chosen).toHaveBeenCalledTimes(2);
  });
});
