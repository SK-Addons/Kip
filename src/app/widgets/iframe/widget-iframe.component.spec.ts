import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { beforeEach, describe, expect, it } from 'vitest';
import { WidgetRuntimeDirective } from '../../widget-kit/runtime/widget-runtime.directive';
import type { WidgetConfig } from '../../core/widget/widget-config';
import type { ITheme } from '../../core/theme/theme.service';
import { DashboardService } from '../../core/dashboard/dashboard.service';
import { ShortcutsService } from '../../core/input/shortcuts.service';
import { SidebarsService } from '../../core/ui/sidebars.service';
import { EmbeddedPageDirective } from '../../widget-kit/embedded-page/embedded-page.directive';
import { WidgetIframeComponent } from './widget-iframe.component';

describe('WidgetIframeComponent', () => {
  let fixture: ComponentFixture<WidgetIframeComponent>;
  const options = signal<WidgetConfig | undefined>(undefined);
  const iframe = (): HTMLIFrameElement => fixture.nativeElement.querySelector('iframe');

  beforeEach(async () => {
    options.set({ widgetUrl: 'about:blank', allowInput: false });
    await TestBed.configureTestingModule({
      imports: [WidgetIframeComponent],
      providers: [
        { provide: WidgetRuntimeDirective, useValue: { options } },
        { provide: DashboardService, useValue: {} },
        { provide: ShortcutsService, useValue: {} },
        { provide: SidebarsService, useValue: {} }
      ]
    }).compileComponents();
    fixture = TestBed.createComponent(WidgetIframeComponent);
    fixture.componentRef.setInput('id', 'embed-1');
    fixture.componentRef.setInput('type', 'widget-iframe');
    fixture.componentRef.setInput('theme', {} as ITheme);
  });

  it('lets the page take input only when the option allows it', () => {
    options.set({ widgetUrl: '/page', allowInput: false });
    fixture.detectChanges();
    expect(iframe().inert).toBe(true);

    options.set({ widgetUrl: '/page', allowInput: true });
    fixture.detectChanges();
    expect(iframe().inert).toBe(false);
  });

  it('keeps the swipes of KIP over its page', () => {
    options.set({ widgetUrl: '/page', allowInput: true });
    fixture.detectChanges();
    const page = fixture.debugElement.query(By.directive(EmbeddedPageDirective));
    expect(page.injector.get(EmbeddedPageDirective).swipes()).toBe(true);
  });

  it('shows a message instead of the page when the URL is not a web address', () => {
    options.set({ widgetUrl: 'about:blank', allowInput: true });
    fixture.detectChanges();
    expect(iframe()).toBeNull();
    expect(fixture.nativeElement.textContent).toContain('Empty or bad URL');
  });
});
