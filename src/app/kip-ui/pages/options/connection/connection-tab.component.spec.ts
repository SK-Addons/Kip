import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LocalConfigService } from '../../../../core/config/local-config.service';
import { ConnectionTabComponent } from './connection-tab.component';

describe('ConnectionTabComponent', () => {
  let fixture: ComponentFixture<ConnectionTabComponent>;
  const element = () => fixture.nativeElement as HTMLElement;

  beforeEach(async () => {
    // The page's numbers are HTML: without a canvas, the chart is not drawn.
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    localStorage.clear();
    fixture = TestBed.createComponent(ConnectionTabComponent);
    fixture.detectChanges();
    await fixture.whenStable();
  });

  // The real LocalConfigService keeps this device's settings in the browser: none is left for the next test file.
  afterEach(() => localStorage.clear());

  it('shows This device first, then Sign-in, the data received, the traffic and About', () => {
    expect([...element().querySelectorAll('settings-section > h2')].map(title => title.textContent))
      .toEqual(['This device', 'Sign-in', 'Data received', 'Signal K Traffic', 'About']);
  });

  it('draws the traffic chart only while the tab is shown', () => {
    expect(element().querySelector('settings-signalk-traffic')).not.toBeNull();

    fixture.componentRef.setInput('active', false);
    fixture.detectChanges();

    expect(element().querySelector('settings-signalk-traffic')).toBeNull();
  });

  it('receives other vessels by default; turned off, it unsubscribes from the remote sources at once', async () => {
    const receive = [...element().querySelectorAll('mat-slide-toggle')].find(toggle => toggle.textContent?.includes('Receive other vessels'))!
      .querySelector('button[role="switch"]') as HTMLButtonElement;
    expect(receive.getAttribute('aria-checked')).toBe('true');

    receive.click();
    await fixture.whenStable();

    expect(TestBed.inject(LocalConfigService).unsubscribeRemoteSources()).toBe(true);
  });
});
