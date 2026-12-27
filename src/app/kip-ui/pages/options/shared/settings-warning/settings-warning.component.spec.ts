import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { SettingsWarningComponent } from './settings-warning.component';

@Component({
  imports: [SettingsWarningComponent],
  template: `
    <settings-warning class="section">Enable the KIP plugin.</settings-warning>
    <settings-warning class="under-switch" control>No sun data yet.</settings-warning>`
})
class HostComponent {}

describe('SettingsWarningComponent', () => {
  it('shows its text after a warning icon that screen readers skip', () => {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    const warning = fixture.nativeElement.querySelector('settings-warning.section') as HTMLElement;

    expect(warning.querySelector('mat-icon')?.getAttribute('aria-hidden')).toBe('true');
    expect(warning.querySelector('span')?.textContent).toBe('Enable the KIP plugin.');
    expect(warning.classList).not.toContain('control');
  });

  it('takes the level of a control hint under a switch', () => {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();

    expect((fixture.nativeElement.querySelector('settings-warning.under-switch') as HTMLElement).classList).toContain('control');
  });
});
