import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { SettingsSectionComponent } from './settings-section.component';
import { SettingsItemComponent } from '../settings-item/settings-item.component';
import { SettingsWarningComponent } from '../../../../shared/settings-warning/settings-warning.component';

@Component({
  imports: [SettingsSectionComponent, SettingsItemComponent, SettingsWarningComponent],
  template: `
    <settings-section label="Night mode" [text]="text">
      <settings-item>Look</settings-item>
      <settings-warning>No sun data yet.</settings-warning>
      <settings-item>Follow the sun</settings-item>
    </settings-section>`
})
class HostComponent {
  text: string | undefined = 'Night mode keeps the screen readable in the dark.';
}

@Component({
  imports: [SettingsSectionComponent],
  template: `<settings-section name="Profiles" text="Keep other setups."><p>A row</p></settings-section>`
})
class UntitledHostComponent {}

describe('SettingsSectionComponent', () => {
  function render(text?: string) {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.componentInstance.text = text;
    fixture.detectChanges();
    return fixture.nativeElement.querySelector('settings-section') as HTMLElement;
  }

  it('is a group named by its title, with its settings under it', () => {
    const section = render('Night mode keeps the screen readable in the dark.');
    const title = section.querySelector('h2');

    expect(section.getAttribute('role')).toBe('group');
    expect(section.getAttribute('aria-labelledby')).toBe(title?.id);
    expect(title?.textContent).toBe('Night mode');
    expect(section.querySelector('p')?.textContent).toBe('Night mode keeps the screen readable in the dark.');
    expect([...section.querySelectorAll('settings-item')].map(item => item.textContent)).toEqual(['Look', 'Follow the sun']);
  });

  it('shows its warning above its settings, outside their list', () => {
    const section = render();

    expect(section.querySelector('.items settings-warning')).toBeNull();
    expect(section.querySelector(':scope > settings-warning')?.nextElementSibling?.classList).toContain('items');
  });

  it('shows no text when the group has none', () => {
    expect(render(undefined).querySelector('p')).toBeNull();
  });

  it('is named by its name when something above gives its title, such as a switch of lists', () => {
    const fixture = TestBed.createComponent(UntitledHostComponent);
    fixture.detectChanges();
    const section = fixture.nativeElement.querySelector('settings-section') as HTMLElement;

    expect(section.querySelector('h2')).toBeNull();
    expect(section.getAttribute('aria-label')).toBe('Profiles');
    expect(section.hasAttribute('aria-labelledby')).toBe(false);
  });
});
