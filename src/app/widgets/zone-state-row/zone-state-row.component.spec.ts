import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import type { ITheme } from '../../core/services/app-service';
import { ZoneStateRowComponent } from './zone-state-row.component';

describe('ZoneStateRowComponent', () => {
  let fixture: ComponentFixture<ZoneStateRowComponent>;

  const make = (notificationState?: string, notificationMessage?: string): void => {
    fixture.componentRef.setInput('control', { ctrlLabel: 'Bilge', type: '4', pathID: 'p', color: 'contrast', notificationState, notificationMessage });
    fixture.detectChanges();
  };
  const el = (s: string): HTMLElement | null => fixture.nativeElement.querySelector(s);

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [ZoneStateRowComponent] }).compileComponents();
    fixture = TestBed.createComponent(ZoneStateRowComponent);
  });

  it('shows label, message and state', () => {
    make('normal', 'All good');
    expect(el('.label')?.textContent?.trim()).toBe('Bilge');
    expect(el('.message')?.textContent?.trim()).toBe('All good');
    expect(el('.state')?.textContent?.trim()).toBe('Normal');
    expect(el('.row')?.classList.contains('state-normal')).toBe(true);
  });

  it('tags the row with its state for the shared severity bar colours', () => {
    make('warn', 'High water');
    expect(el('.state')?.textContent?.trim()).toBe('Warn');
    expect(el('.row')?.classList.contains('state-warn')).toBe(true);
  });

  it('blinks slowly for alarm and quickly for emergency', () => {
    make('alarm');
    expect(el('.row')?.classList.contains('blink-slow')).toBe(true);
    make('emergency');
    expect(el('.row')?.classList.contains('blink-fast')).toBe(true);
  });

  it('shows a placeholder before any notification arrives', () => {
    make(undefined);
    expect(el('.state')?.textContent?.trim()).toBe('--');
    expect(el('.message')).toBeNull();
  });

  it('colours the label with the control colour, as KIP does', () => {
    fixture.componentRef.setInput('theme', { blue: '#29f', blueDim: '#16a', blueDimmer: '#035' } as unknown as ITheme);
    fixture.componentRef.setInput('control', { ctrlLabel: 'Bilge', type: '4', pathID: 'p', color: 'blue', notificationState: 'normal' });
    fixture.detectChanges();
    expect(el('.row')?.style.getPropertyValue('--ctrl-color')).toBe('#29f');
  });
});
