import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';
import { LocalConfigService } from '../../../../../core/config/local-config.service';
import { type ITrafficSample, SignalKTrafficService } from '../../../../../core/signalk/signalk-traffic.service';
import { formatNumber as n } from '../../../../../widget-kit/text/number-format.util';
import { elementText } from '../../../../../../test-helpers/element-text';
import { SettingsSignalkTrafficComponent } from './traffic.component';

describe('SettingsSignalkTrafficComponent', () => {
  it('shows how much came in the last second, then the share of each kind', () => {
    // The page's numbers are HTML: without a canvas, the chart is not drawn.
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    const samples = signal<readonly ITrafficSample[]>([]);
    const unsubscribeRemoteSources = signal(false);
    TestBed.configureTestingModule({
      imports: [SettingsSignalkTrafficComponent],
      providers: [
        { provide: SignalKTrafficService, useValue: { samples } },
        { provide: LocalConfigService, useValue: { unsubscribeRemoteSources } }
      ]
    });
    const fixture = TestBed.createComponent(SettingsSignalkTrafficComponent);
    const text = (selector: string) => [...(fixture.nativeElement as HTMLElement).querySelectorAll(selector)]
      .map(elementText);
    fixture.detectChanges();
    expect(text('.total')).toEqual(['0 kbit/s']);

    const size = { own: 15_000, others: 4_000, notifications: 0, metadata: 1_000, api: 0 };
    samples.set([{ timestamp: 1000, messages: 38, items: 220, size }]);
    fixture.detectChanges();

    expect(text('.total')).toEqual(['160 kbit/s']);
    expect(text('dt')).toEqual(['API requests', 'Other vessels', 'Metadata', 'Notifications', 'This boat']);
    expect(text('dd')).toEqual(['0 kbit/s', '0%', '32 kbit/s', '20%', `${n(8, 1)} kbit/s`, '5%', '0 kbit/s', '0%', '120 kbit/s', '75%']);
    expect(text('.details')).toEqual(['38 messages/s, 220 updates/s']);

    unsubscribeRemoteSources.set(true);
    fixture.detectChanges();
    expect(text('.total')).toEqual(['128 kbit/s']);
    expect(text('dt')).toEqual(['API requests', 'Metadata', 'Notifications', 'This boat']);

    samples.set([{ timestamp: 2000, messages: 38, items: 220, size: { ...size, own: 200_000 } }]);
    fixture.detectChanges();
    expect(text('.total')).toEqual([`${n(1.6, 1)} Mbit/s`]);
  });
});
