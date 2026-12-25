import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { WidgetsListComponent } from './widgets-list.component';
import { WidgetWithPluginStatus, WidgetService } from '../../../core/widget/widget.service';

const TEXT = {
  selector: 'widget-text', name: 'Text', description: 'Shows text', category: 'Core',
  icon: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><path d="M1 1h6" /></svg>',
  isDependencyValid: true, pluginsStatus: [], verdict: null
};
const RACER = { ...TEXT, selector: 'widget-racer-line', name: 'Racer Line', category: 'Racing' };

describe('WidgetsListComponent', () => {
  let component: WidgetsListComponent;
  let fixture: ComponentFixture<WidgetsListComponent>;
  const choose = vi.fn();

  beforeEach(async () => {
    choose.mockReset();
    await TestBed.configureTestingModule({
      imports: [WidgetsListComponent],
      providers: [
        { provide: WidgetService, useValue: { categories: ['Core', 'Racing'], getKipWidgetsWithStatus: vi.fn().mockResolvedValue([TEXT, RACER]) } }
      ]
    })
    .compileComponents();

    fixture = TestBed.createComponent(WidgetsListComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('choose', choose);
    fixture.detectChanges();
  });

  const select = (widget: Partial<WidgetWithPluginStatus>) =>
    (component as unknown as { onSelectWidget: (w: Partial<WidgetWithPluginStatus>) => Promise<void> }).onSelectWidget(widget);

  it('should show each widget with the icon of its definition', async () => {
    await fixture.whenStable();
    fixture.detectChanges();

    const card = (fixture.nativeElement as HTMLElement).querySelector('widget-list-card');
    expect(card?.textContent).toContain('Text');
    expect(card?.querySelector('mat-icon path')?.getAttribute('d')).toBe('M1 1h6');
  });

  it('should hand over the first widget chosen only', () => {
    select({ name: 'Text', selector: 'widget-text', isDependencyValid: true });
    select({ name: 'Label', selector: 'widget-label', isDependencyValid: true });

    expect(choose).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ name: 'Text', selector: 'widget-text' }));
  });

  it('should show every widget under All, and those of a category under its tab', async () => {
    await fixture.whenStable();
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    const names = () => [...element.querySelectorAll('widget-list-card .name')].map(name => name.textContent);
    expect([...element.querySelectorAll('[mat-tab-link]')].map(tab => tab.textContent?.trim())).toEqual(['All', 'Core', 'Racing']);
    expect(names()).toEqual(['Text', 'Racer Line']);

    element.querySelectorAll<HTMLButtonElement>('[mat-tab-link]')[2].click();
    fixture.detectChanges();

    expect(names()).toEqual(['Racer Line']);
  });

  it('should take another choice once the first is handled', async () => {
    await select({ name: 'Text', selector: 'widget-text', isDependencyValid: true });
    await select({ name: 'Label', selector: 'widget-label', isDependencyValid: true });

    expect(choose).toHaveBeenCalledTimes(2);
  });

  it('should ignore a widget whose plugins are missing', () => {
    select({ name: 'Autopilot', selector: 'widget-autopilot', isDependencyValid: false });

    expect(choose).not.toHaveBeenCalled();
  });
});
