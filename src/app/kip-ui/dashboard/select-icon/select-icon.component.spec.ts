import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SelectIconComponent } from './select-icon.component';

describe('SelectIconComponent', () => {
  let component: SelectIconComponent;
  let fixture: ComponentFixture<SelectIconComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [SelectIconComponent]
    })
    .compileComponents();

    fixture = TestBed.createComponent(SelectIconComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  describe('as a group of radio buttons', () => {
    const items = () => Array.from<HTMLElement>(fixture.nativeElement.querySelectorAll('[role=radio]'));
    const press = (key: string) => {
      fixture.nativeElement.querySelector('[role=radio][tabindex="0"]')
        .dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
      fixture.detectChanges();
    };
    let chosen: string[];

    beforeEach(() => {
      chosen = [];
      component.selectedIcon.subscribe(id => chosen.push(id));
      component.icons.set([{ id: 'dashboard-dashboard' }, { id: 'dashboard-sail-boat' }, { id: 'dashboard-engine' }]);
      component.selected.set('dashboard-sail-boat');
      document.body.appendChild(fixture.nativeElement);
      fixture.detectChanges();
    });

    afterEach(() => fixture.nativeElement.remove());

    it('names each icon and marks the selected one', () => {
      expect(items().map(item => item.getAttribute('aria-label'))).toEqual(['dashboard', 'sail boat', 'engine']);
      expect(items().map(item => item.getAttribute('aria-checked'))).toEqual(['false', 'true', 'false']);
    });

    it('is one Tab stop: the selected icon', () => {
      expect(items().map(item => item.tabIndex)).toEqual([-1, 0, -1]);
    });

    it('selects the next or previous icon with the arrows, and moves the focus to it', () => {
      press('ArrowRight');
      expect(component.selected()).toBe('dashboard-engine');
      expect(document.activeElement).toBe(items()[2]);

      press('ArrowDown');
      expect(component.selected()).toBe('dashboard-dashboard');

      press('ArrowLeft');
      press('ArrowUp');
      expect(component.selected()).toBe('dashboard-sail-boat');
      expect(items().map(item => item.tabIndex)).toEqual([-1, 0, -1]);
      expect(chosen).toEqual(['dashboard-engine', 'dashboard-dashboard', 'dashboard-engine', 'dashboard-sail-boat']);
    });

    it('goes to the first and the last icon with Home and End', () => {
      press('End');
      expect(component.selected()).toBe('dashboard-engine');

      press('Home');
      expect(component.selected()).toBe('dashboard-dashboard');
    });
  });
});
