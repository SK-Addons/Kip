import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ThemeService } from '../../core/theme/theme.service';
import { ConfigService } from '../../core/config/config.service';
import { SignalKConnectionService } from '../../core/signalk/signalk-connection.service';
import { EmbeddedPageDirective } from '../../widget-kit/embedded-page/embedded-page.directive';
import { WidgetFreeboardskComponent } from './widget-freeboardsk.component';

describe('WidgetFreeboardskComponent', () => {
  let fixture: ComponentFixture<WidgetFreeboardskComponent>;
  const iframe = (): HTMLIFrameElement => fixture.nativeElement.querySelector('iframe');

  const create = (inputs: Record<string, unknown> = {}): void => {
    fixture = TestBed.createComponent(WidgetFreeboardskComponent);
    for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
    fixture.detectChanges();
  };

  beforeEach(() => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('shows Freeboard-SK from the Signal K server', () => {
    create();
    expect(iframe().src).toBe(`${TestBed.inject(SignalKConnectionService).serverUrl}/@signalk/freeboard-sk/`);
  });

  for (const disableWidgetShell of [false, true]) {
    describe(disableWidgetShell ? 'in the Chartplotter panel' : 'as a widget', () => {
      const swipes = (): boolean =>
        fixture.debugElement.query(By.directive(EmbeddedPageDirective)).injector.get(EmbeddedPageDirective).swipes();

      it('keeps the swipes of KIP over the chart, unless they are disabled', () => {
        create({ disableWidgetShell });
        expect(swipes()).toBe(true);

        fixture.componentRef.setInput('swipeDisabled', true);
        fixture.detectChanges();
        expect(swipes()).toBe(false);
      });

      it('sets the night mode of Freeboard-SK with its own', () => {
        TestBed.inject(ConfigService).setSettings({ redNightMode: true });
        const app = TestBed.inject(ThemeService);
        create({ disableWidgetShell });
        const postMessage = vi.spyOn(iframe().contentWindow as Window, 'postMessage').mockImplementation(() => undefined);

        iframe().dispatchEvent(new Event('load'));
        expect(postMessage).toHaveBeenLastCalledWith({ settings: { autoNightMode: false } }, '*');

        app.isNightMode.set(true);
        fixture.detectChanges();
        expect(postMessage).toHaveBeenLastCalledWith({ commands: { nightModeEnable: true } }, '*');
      });
    });
  }
});
