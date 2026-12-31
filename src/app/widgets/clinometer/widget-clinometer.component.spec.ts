import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { WidgetClinometerComponent } from './widget-clinometer.component';
import { WidgetRuntimeDirective } from '../../widget-kit/runtime/widget-runtime.directive';
import { formatNumber } from '../../widget-kit/text/number-format.util';
import { FakeWidgetData } from '../../../test-helpers/fake-widget-data';
import { WidgetDataDirective } from '../../widget-kit/runtime/widget-data.directive';

describe('WidgetClinometerComponent', () => {
  let fixture: ComponentFixture<WidgetClinometerComponent>;
  let component: WidgetClinometerComponent;
  let data: FakeWidgetData;
  const send = (value: number | null) => data.setReading('angle', { value });

  beforeEach(async () => {
    data = new FakeWidgetData({});
    await TestBed.configureTestingModule({
      imports: [WidgetClinometerComponent],
      providers: [
        {
          provide: WidgetRuntimeDirective,
          useValue: {
            options: () => ({
              gauge: { sideLabel: true },
              paths: {
                angle: {
                  path: 'self.navigation.attitude.roll',
                  // gaugeTweenMs(25) is 0: needles move at once, so each update can be checked.
                  sampleTime: 25,
                },
              },
              numDecimal: 1,
              title: 'Heel',
              color: 'contrast',
            }),
          },
        },
        {
          provide: WidgetDataDirective,
          useValue: data,
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(WidgetClinometerComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('id', 'heel-1');
    fixture.componentRef.setInput('type', 'widget-heel-gauge');
    fixture.componentRef.setInput('theme', {
      contrast: '#fff',
      zoneNominal: '#0f0',
      zoneWarn: '#ff0',
      zoneAlarm: '#f00',
      zoneAlert: '#f0f',
      zoneEmergency: '#00f',
    });
  });

  it('should create and render widget title', () => {
    fixture.detectChanges();

    expect(component).toBeTruthy();
    expect(fixture.nativeElement.textContent).toContain('Heel');
    TestBed.tick();
    expect(fixture.nativeElement.querySelector('.value').textContent).toBe('--');
    expect(fixture.nativeElement.querySelector('.value-unit').textContent).toBe('');
  });

  it('should draw both scales with their ticks and numerals', () => {
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;

    const numerals = Array.from(el.querySelectorAll('.numeral')).map(t => t.textContent?.trim());
    expect(numerals).toEqual([
      '5', '4', '3', '2', '1', '0', '1', '2', '3', '4', '5',
      '40', '30', '20', '10', '0', '10', '20', '30', '40',
    ]);
    // 11 major and 10 minor marks on the fine scale, 9 and 8 on the coarse one.
    const marks = (sel: string) => Array.from(el.querySelectorAll(sel)).map(p => (p.getAttribute('d')?.match(/M/g) ?? []).length);
    expect(marks('.tick-major')).toEqual([11, 9]);
    expect(marks('.tick-minor')).toEqual([10, 8]);
    expect(el.querySelectorAll('.track')[0].getAttribute('d')).toBeTruthy();
  });

  it('should hide the needles until a reading arrives, then point them straight down at level', () => {
    fixture.detectChanges();
    TestBed.tick();
    const el: HTMLElement = fixture.nativeElement;
    const needles = el.querySelectorAll('.needle');
    expect(Array.from(needles).map(p => p.getAttribute('visibility'))).toEqual(['hidden', 'hidden']);

    send(0);
    fixture.detectChanges();
    TestBed.tick();
    expect(Array.from(needles).map(p => p.getAttribute('visibility'))).toEqual([null, null]);
    // Drawn at 12 o'clock, turned half a turn about each arc's centre, on the drawing's centre line.
    for (const needle of Array.from(needles)) {
      const [turn, cx] = (needle.getAttribute('transform')?.match(/^rotate\(([-\d.e]+) ([-\d.e]+) [-\d.e]+\)$/) ?? []).slice(1).map(Number);
      expect(turn).toBeCloseTo(180, 6);
      expect(cx).toBe(200);
    }
    expect(el.querySelector('.value')?.textContent).toBe(formatNumber(0, 1));
    expect(el.querySelector('.value-unit')?.textContent).toBe('°Level');
    // Degree sign raised, side label back on the baseline.
    const raise = Number(el.querySelector('.value-unit')?.getAttribute('dy'));
    expect(raise).toBeLessThan(0);
    expect(Number(el.querySelector('.value-unit tspan')?.getAttribute('dy'))).toBe(-raise);
  });

  it('says Level when the number shown is 0, else the side', () => {
    fixture.detectChanges();
    const shown = (heel: number) => {
      send(heel);
      fixture.detectChanges();
      return fixture.nativeElement.querySelector('.value-unit')?.textContent;
    };
    expect(shown(0.04)).toBe('°Level');
    expect(shown(-0.04)).toBe('°Level');
    expect(shown(0.06)).toBe('°Stbd');
    expect(shown(-3)).toBe('°Port');
  });

  it('should hide the needles and show dashes for a missing reading', () => {
    fixture.detectChanges();
    send(3);
    fixture.detectChanges();
    TestBed.tick();
    send(null);
    fixture.detectChanges();
    TestBed.tick();
    const el: HTMLElement = fixture.nativeElement;
    expect(Array.from(el.querySelectorAll('.needle')).map(p => p.getAttribute('visibility'))).toEqual(['hidden', 'hidden']);
    expect(el.querySelector('.value')?.textContent).toBe('--');
  });

  it('should stop the needles at the scale ends', () => {
    fixture.detectChanges();
    send(60);
    fixture.detectChanges();
    TestBed.tick();
    const [fine, coarse] = Array.from(fixture.nativeElement.querySelectorAll('.needle')).map(p => (p as Element).getAttribute('transform'));
    send(5);
    fixture.detectChanges();
    TestBed.tick();
    // 60° pins the fine needle at 5°, and the coarse one at 40°.
    expect(fixture.nativeElement.querySelectorAll('.needle')[0].getAttribute('transform')).toBe(fine);
    send(40);
    fixture.detectChanges();
    TestBed.tick();
    expect(fixture.nativeElement.querySelectorAll('.needle')[1].getAttribute('transform')).toBe(coarse);
  });
});
