import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Subject } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SignalkRequestsService } from '../../core/signalk/signalk-requests.service';
import { formatNumber } from '../../widget-kit/text/number-format.util';
import type { WidgetConfig } from '../../core/widget/widget-config';
import { WidgetDataDirective } from '../../widget-kit/runtime/widget-data.directive';
import { resolvedConfig } from '../../core/widget/widget-paths';
import { WidgetRuntimeDirective } from '../../widget-kit/runtime/widget-runtime.directive';
import type { ITheme } from '../../core/theme/theme.service';
import { FakeWidgetData } from '../../../test-helpers/fake-widget-data';
import { WidgetRacerLineComponent } from './widget-racer-line.component';
import * as config from './widget-racer-line.config';

describe('WidgetRacerLineComponent', () => {
  let fixture: ComponentFixture<WidgetRacerLineComponent>;
  let data: FakeWidgetData;
  const options = signal<WidgetConfig>({});
  const theme = { contrast: 'white', zoneAlarm: 'red', zoneWarn: 'orange', zoneAlert: 'yellow' } as ITheme;

  const show = (key: string, value: unknown, stale = false): void => {
    data.setReading(key, { value, ...(stale && { staleness: { stale, since: null, lastValue: value } }) });
    fixture.detectChanges();
  };
  const element = (selector: string) => fixture.nativeElement.querySelector(selector) as HTMLElement | null;
  const text = (selector: string) => element(selector)?.textContent?.trim();
  const isMasked = (selector: string) => element(selector)?.classList.contains('kip-stale-mask');
  const accent = () => element('.tile:has(> .reading)')?.style.getPropertyValue('--accent');
  const toMode = (mode: number) => {
    for (let i = 0; i < mode; i++) element('.key-mode')?.click();
    fixture.detectChanges();
  };

  beforeEach(() => {
    data = new FakeWidgetData({});
    options.set(resolvedConfig(config, {}));
    TestBed.configureTestingModule({
      providers: [
        { provide: WidgetDataDirective, useValue: data },
        { provide: WidgetRuntimeDirective, useValue: { options } },
        { provide: SignalkRequestsService, useValue: { putRequest: vi.fn(), subscribeRequest: () => new Subject() } }
      ]
    });
    fixture = TestBed.createComponent(WidgetRacerLineComponent);
    fixture.componentRef.setInput('id', 'line-1');
    fixture.componentRef.setInput('type', 'widget-racer-line');
    fixture.componentRef.setInput('theme', theme);
    fixture.detectChanges();
  });

  it('shows no value before the data arrives', () => {
    expect(text('.value')).toBe('--');
    expect(text('.time-value')).toBe('-:--');
    expect(text('.length-value')).toBe('');
    expect(text('.bias.port')).toBe('');
  });

  it('says that the boat is over the line, in the alarm colour', () => {
    show('dtsPath', 15);
    expect([element('.mark-ocs'), accent()]).toEqual([null, 'yellow']);

    show('dtsPath', 0);
    expect([element('.mark-ocs'), accent()]).toEqual([null, 'orange']);

    show('dtsPath', -2);
    expect([text('.mark-ocs'), accent()]).toEqual(['OCS', 'red']);
  });

  it('keeps a stale distance under its mask, without OCS nor its colour', () => {
    show('ttlPath', 65);
    show('dtsPath', -2, true);

    expect(text('.value')).toBe(formatNumber(-2, 0));
    expect(isMasked('.fit')).toBe(true);
    expect(element('.mark-ocs')).toBeNull();
    expect(accent()).not.toBe('red');
    expect(isMasked('.time')).toBe(false);
  });

  it('gives each end what it gains or loses, and masks both when the bias is stale', () => {
    show('lineBiasPath', 4);
    expect([text('.bias.port'), text('.bias.stbd')]).toEqual([`${formatNumber(-4, 0)}m`, `${formatNumber(4, 0, { signed: true })}m`]);

    show('lineBiasPath', 4, true);
    expect([isMasked('.bias.port'), isMasked('.bias.stbd')]).toEqual([true, true]);
  });

  it('shows the length and the name of the line whatever their age, and never counts them as stale data', () => {
    show('lineLengthPath', 100, true);
    show('startLineNamePath', 'Club', true);

    expect(text('.length-value')).toBe(`${formatNumber(100, 0)}m`);
    expect(text('.mark-line')).toBe('Club');
    expect(element('.kip-stale-mask')).toBeNull();
    expect(data.usedReadings().sort()).toEqual(['dtsPath', 'lineBiasPath', 'ttbPath', 'ttlPath']);

    toMode(1);
    expect(data.usedReadings()).not.toContain('lineBiasPath');
  });

  it('shows the lengths in the display unit, and keeps its colour limits in metres', () => {
    options.update(current => ({ ...current, convertUnitTo: 'feet' }));
    show('dtsPath', 15);
    show('lineLengthPath', 100);

    expect(text('.value')).toBe(formatNumber(49, 0));
    expect(text('.fit .kip-unit')).toBe('ft');
    expect(text('.length-value')).toBe(`${formatNumber(328, 0)}′`);
    expect(accent()).toBe('yellow');
  });

  it('shows no value in a unit it does not know, not a 0', () => {
    options.update(current => ({ ...current, convertUnitTo: 'cubits' }));
    show('dtsPath', 15);

    expect(text('.value')).toBe('--');
  });

  describe('the Line key', () => {
    const list = (...names: string[]) => names.map(startLineName => ({ startLineName }));

    beforeEach(() => {
      show('linesPath', list('Club', 'Bay'));
      show('startLineNamePath', 'Club');
      toMode(4);
    });

    it('starts at the line in use, then goes round the lines', () => {
      const seen = [0, 1, 2, 3].map(() => {
        const name = text('.key-line');
        element('.key-blue.key-narrow')?.click();
        fixture.detectChanges();
        return name;
      });
      expect(seen).toEqual(['Club', 'Bay', 'Default', 'Club']);
    });

    it('stays where the user is while the lines are the same, and follows a change of line', () => {
      element('.key-blue.key-narrow')?.click();
      show('linesPath', list('Club', 'Bay'));
      show('linesPath', list('Club', 'Bay'), true);
      expect(text('.key-line')).toBe('Bay');

      show('startLineNamePath', '');
      expect(text('.key-line')).toBe('Default');
    });
  });
});
