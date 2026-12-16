import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { describe, it, expect } from 'vitest';
import { WidgetRuntimeDirective } from '../../core/directives/widget-runtime.directive';
import { WidgetStreamsDirective } from '../../core/directives/widget-streams.directive';
import type { IWidgetPath } from '../../core/interfaces/widgets-interface';
import type { ITheme } from '../../core/services/app-service';
import type { IPathUpdate } from '../../core/services/data.service';
import { UnitsService } from '../../core/services/units.service';
import { SvgWindsteerComponent } from '../svg-windsteer/svg-windsteer.component';
import { trueWindToBow, WidgetWindComponent } from './widget-windsteer.component';

const ANGLE = 'self.environment.wind.angleTrueWater';
const DIRECTION = 'self.environment.wind.directionTrue';

describe('trueWindToBow (#1066, #1063)', () => {
  it.each([ANGLE, 'self.environment.wind.angleTrueGround', 'self.performance.beatAngle'])(
    'keeps an angle to the bow as it is, whatever the heading: %s', path => {
      expect(trueWindToBow(path, 45, 90)).toBe(45);
      expect(trueWindToBow(path, 45, 130)).toBe(45);
    });

  it.each([DIRECTION, 'self.environment.wind.directionMagnetic'])('takes the heading off a compass direction: %s', path => {
    expect(trueWindToBow(path, 135, 90)).toBe(45);
    expect(trueWindToBow(path, 10, 350)).toBe(20);
    expect(trueWindToBow(path, 350, 10)).toBe(340);
  });
});

describe('WidgetWindComponent', () => {
  it.each([
    { name: 'an angle to the bow', path: ANGLE, received: [45, 5], compassModeEnabled: true },
    { name: 'a compass direction', path: DIRECTION, received: [135, 135], compassModeEnabled: true },
    { name: 'a compass direction, compass mode off', path: DIRECTION, received: [135, 135], compassModeEnabled: false }
  ])('keeps the true wind marker right when the boat turns in a steady wind: $name', ({ path, received, compassModeEnabled }) => {
    const callbacks: Record<string, (update: IPathUpdate) => void> = {};
    const send = (key: string, value: number) => callbacks[key]({ data: { value, timestamp: null }, state: 'normal' } as IPathUpdate);
    const { trueWindAngle, ...paths } = WidgetWindComponent.DEFAULT_CONFIG.paths as Record<string, IWidgetPath>;
    const options = signal({
      ...WidgetWindComponent.DEFAULT_CONFIG, windSectorEnable: false, compassModeEnabled,
      paths: { ...paths, trueWindAngle: { ...trueWindAngle, path } }
    });
    TestBed.configureTestingModule({
      imports: [WidgetWindComponent],
      providers: [
        { provide: WidgetRuntimeDirective, useValue: { options } },
        { provide: WidgetStreamsDirective, useValue: { observe: (key: string, next: (update: IPathUpdate) => void) => { callbacks[key] = next; } } },
        { provide: UnitsService, useValue: { getSymbol: () => '' } }
      ]
    });
    const fixture = TestBed.createComponent(WidgetWindComponent);
    fixture.componentRef.setInput('id', 'wind');
    fixture.componentRef.setInput('type', 'widget-wind-steer');
    fixture.componentRef.setInput('theme', {} as ITheme);
    fixture.detectChanges();
    const marker = () => {
      fixture.detectChanges();
      return (fixture.debugElement.query(By.directive(SvgWindsteerComponent)).componentInstance as unknown as { trueWindAngle: () => number }).trueWindAngle();
    };

    send('headingPath', 90);
    send('trueWindAngle', received[0]);
    expect(marker()).toBe(45);

    send('headingPath', 130);
    send('trueWindAngle', received[1]);
    expect(marker()).toBe(5);
  });
});
