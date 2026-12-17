import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { WidgetLayoutComponent } from './widget-layout.component';

@Component({
  selector: 'test-widget',
  imports: [WidgetLayoutComponent],
  template: `
    <widget-layout [titleText]="title()" color="blue">
      @if (mark()) {
        <span widgetHeaderEnd class="mark">OCS</span>
      }
      <p class="reading">12.3</p>
    </widget-layout>`
})
class TestWidgetComponent {
  public readonly title = signal('Speed');
  public readonly mark = signal(false);
}

describe('WidgetLayoutComponent', () => {
  let fixture: ComponentFixture<TestWidgetComponent>;
  const find = (selector: string) => fixture.nativeElement.querySelector(selector) as HTMLElement;

  beforeEach(() => {
    fixture = TestBed.createComponent(TestWidgetComponent);
    fixture.detectChanges();
  });

  it('shows the title above the content', () => {
    expect(find('.header widget-title').textContent?.trim()).toBe('Speed');
    expect(find('.body .reading')).not.toBeNull();
  });

  it('gives the content the colour of the widget', () => {
    expect(find('.tile').style.color).toBe('var(--kip-blue-color)');
  });

  it('puts a marked element beside the title', () => {
    fixture.componentInstance.mark.set(true);
    fixture.detectChanges();

    expect(find('.header .mark')).not.toBeNull();
    expect(find('.body .mark')).toBeNull();
  });

  it('has an empty header, which takes no room, without a title or anything beside it', () => {
    fixture.componentInstance.title.set('');
    fixture.detectChanges();

    expect(find('.header').matches(':empty')).toBe(true);
  });

  it('keeps the header for an element beside an empty title', () => {
    fixture.componentInstance.title.set('');
    fixture.componentInstance.mark.set(true);
    fixture.detectChanges();

    expect(find('widget-title')).toBeNull();
    expect(find('.header').matches(':empty')).toBe(false);
  });
});
