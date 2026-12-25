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
    const element = show({
      isDependencyValid: false,
      pluginsStatus: [{ name: 'signalk-racer', required: true, state: 'off' }, { name: 'derived-data', required: true, state: 'missing' }]
    });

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

  describe('for an administrator', () => {
    const offWidget = {
      isDependencyValid: false,
      pluginsStatus: [{ name: 'signalk-racer', required: true, state: 'off' as const }, { name: 'derived-data', required: true, state: 'off' as const }],
      verdict: { text: 'Turn on signalk-racer, derived-data to add this widget.', kind: 'action' as const }
    };

    it('turns on the required plugins together from a plugin line, without choosing the widget', () => {
      const turnOn = vi.fn();
      const chosen = vi.fn();
      const element = show(offWidget);
      fixture.componentInstance.turnOn.subscribe(turnOn);
      fixture.componentInstance.chosen.subscribe(chosen);
      const buttons = element.querySelectorAll<HTMLButtonElement>('.plugins button.action');

      buttons[0].click();

      expect(buttons.length).toBe(2);
      expect(turnOn).toHaveBeenCalledExactlyOnceWith(['signalk-racer', 'derived-data']);
      expect(chosen).not.toHaveBeenCalled();
    });

    it('opens the App Store from a plugin that is not installed, without choosing the widget', () => {
      const chosen = vi.fn();
      fixture.componentRef.setInput('appStore', (plugin: string) => `https://boat/admin/#/apps/store?q=${plugin}`);
      const element = show({
        isDependencyValid: false, pluginsStatus: [{ name: 'anchoralarm', required: true, state: 'missing' }],
        verdict: { text: 'Install anchoralarm to add this widget.', kind: 'action' }
      });
      fixture.componentInstance.chosen.subscribe(chosen);
      const link = element.querySelector<HTMLAnchorElement>('a.action')!;
      link.addEventListener('click', event => event.preventDefault());

      link.click();

      expect(link.href).toBe('https://boat/admin/#/apps/store?q=anchoralarm');
      expect(link.target).toBe('_blank');
      expect(chosen).not.toHaveBeenCalled();
    });

    it('waits while another action runs', () => {
      fixture.componentRef.setInput('waiting', true);
      const element = show(offWidget);

      expect(element.querySelector<HTMLButtonElement>('button.action')?.disabled).toBe(true);
    });

    it('shows the steps of an action on its plugins instead of its plugins, then Done', () => {
      fixture.componentRef.setInput('work', { text: 'Turning on signalk-racer…', step: 1, steps: 3 });
      const element = show(offWidget);
      expect(element.querySelector('.plugins')).toBeNull();
      expect(element.querySelector('.work')?.textContent).toContain('Step 1 of 2');

      fixture.componentRef.setInput('work', { text: 'signalk-racer is on · ready to add', step: 3, steps: 3 });
      fixture.detectChanges();

      expect(element.querySelector('.work')?.textContent).toContain('✓');
      expect(element.querySelector('.work-step')?.textContent).toBe('Done');
    });
  });

  it('shows no button to anyone else', () => {
    const element = show({
      isDependencyValid: false, pluginsStatus: [{ name: 'signalk-racer', required: true, state: 'off' }],
      verdict: { text: 'An admin must turn on signalk-racer.', kind: 'locked' }
    });

    expect(element.querySelector('button.action')).toBeNull();
  });
});
