import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { WidgetRuntimeDirective } from '../../core/directives/widget-runtime.directive';
import type { IWidgetSvcConfig } from '../../core/interfaces/widgets-interface';
import type { ITheme } from '../../core/services/app-service';
import { DashboardService } from '../../core/services/dashboard.service';
import { WidgetIframeComponent } from './widget-iframe.component';

describe('WidgetIframeComponent', () => {
  let fixture: ComponentFixture<WidgetIframeComponent>;
  const options = signal<IWidgetSvcConfig | undefined>(undefined);
  const iframe = (): HTMLIFrameElement => fixture.nativeElement.querySelector('iframe');

  beforeEach(async () => {
    options.set({ widgetUrl: 'about:blank', allowInput: false });
    await TestBed.configureTestingModule({
      imports: [WidgetIframeComponent],
      providers: [
        { provide: WidgetRuntimeDirective, useValue: { options } },
        { provide: DashboardService, useValue: {} }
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

  it('shows a message instead of the page when the URL is not a web address', () => {
    options.set({ widgetUrl: 'about:blank', allowInput: true });
    fixture.detectChanges();
    expect(iframe()).toBeNull();
    expect(fixture.nativeElement.textContent).toContain('Empty or bad URL');
  });
});
