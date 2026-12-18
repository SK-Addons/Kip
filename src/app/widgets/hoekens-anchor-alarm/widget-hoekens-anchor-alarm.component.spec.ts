import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { beforeEach, describe, expect, it } from 'vitest';
import type { ITheme } from '../../core/services/app-service';
import { EmbeddedPageDirective } from '../../widget-kit/embedded-page/embedded-page.directive';
import { WidgetHoekensAnchorAlarmComponent } from './widget-hoekens-anchor-alarm.component';

describe('WidgetHoekensAnchorAlarmComponent', () => {
  let fixture: ComponentFixture<WidgetHoekensAnchorAlarmComponent>;

  beforeEach(() => {
    fixture = TestBed.createComponent(WidgetHoekensAnchorAlarmComponent);
    fixture.componentRef.setInput('id', 'anchor-1');
    fixture.componentRef.setInput('type', 'widget-hoekens-anchor-alarm');
    fixture.componentRef.setInput('theme', {} as ITheme);
    fixture.detectChanges();
  });

  it('shows the page of the plugin, from the address of KIP', () => {
    const iframe: HTMLIFrameElement = fixture.nativeElement.querySelector('iframe');
    expect(iframe.src).toBe(`${window.location.origin}/hoekens-anchor-alarm/`);
  });

  it('keeps the swipes of KIP over its page', () => {
    const page = fixture.debugElement.query(By.directive(EmbeddedPageDirective));
    expect(page.injector.get(EmbeddedPageDirective).swipes()).toBe(true);
  });
});
