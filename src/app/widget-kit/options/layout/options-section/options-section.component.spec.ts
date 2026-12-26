import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { disabled, form } from '@angular/forms/signals';
import { MatCheckboxHarness } from '@angular/material/checkbox/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OptionsSectionComponent } from './options-section.component';

@Component({
  imports: [OptionsSectionComponent],
  template: `
    <options-section label="Background Graph" [field]="withCheckbox() ? model.on : undefined" hint="A chart behind the value."
      [invalid]="invalid()" [disabled]="off()" disabledHint="Needs the History API." [flat]="flat()">
      <p class="content">Content</p>
    </options-section>
  `
})
class HostComponent {
  public readonly withCheckbox = signal(false);
  public readonly invalid = signal(false);
  public readonly off = signal(false);
  public readonly flat = signal(false);
  public readonly locked = signal(false);
  public readonly model = form(signal({ on: true }), path => disabled(path.on, { when: () => this.locked() }));
}

describe('OptionsSectionComponent', () => {
  let fixture: ComponentFixture<HostComponent>;
  const section = (): HTMLElement => fixture.nativeElement.querySelector('options-section');
  const checkbox = () => TestbedHarnessEnvironment.loader(fixture).getHarness(MatCheckboxHarness);

  beforeEach(async () => {
    // jsdom lays nothing out, so it has no scrollIntoView.
    Element.prototype.scrollIntoView = vi.fn();
    await TestBed.configureTestingModule({ imports: [HostComponent] }).compileComponents();
    fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
  });

  afterEach(() => {
    delete (Element.prototype as Partial<Element>).scrollIntoView;
  });

  it('shows its title, its hint and its content, without an error', () => {
    expect(section().querySelector('h3')?.textContent?.trim()).toBe('Background Graph');
    expect(section().textContent).toContain('A chart behind the value.');
    expect(section().querySelector('.content')).not.toBeNull();
    expect(section().classList.contains('invalid')).toBe(false);
    expect(section().textContent).not.toContain('Needs the History API.');
  });

  it('has an outline unless it is flat', () => {
    expect(section().classList.contains('flat')).toBe(false);
    fixture.componentInstance.flat.set(true);
    fixture.detectChanges();

    expect(section().classList.contains('flat')).toBe(true);
    expect(section().querySelector('.content')).not.toBeNull();
  });

  it('shows an error icon and says so to a screen reader when an option inside has an error', () => {
    fixture.componentInstance.invalid.set(true);
    fixture.detectChanges();

    expect(section().classList.contains('invalid')).toBe(true);
    expect(section().querySelector('mat-icon')?.textContent).toBe('error');
    expect(section().querySelector('h3')?.textContent).toContain('(has errors)');
  });

  it('says why it cannot be changed while disabled', () => {
    fixture.componentInstance.off.set(true);
    fixture.detectChanges();

    expect(section().classList.contains('disabled')).toBe(true);
    expect(section().textContent).toContain('Needs the History API.');
  });

  it('hides its content while its checkbox is off, keeps its hint, and keeps its title in view', async () => {
    fixture.componentInstance.withCheckbox.set(true);
    fixture.detectChanges();

    await (await checkbox()).uncheck();

    expect(fixture.componentInstance.model.on().value()).toBe(false);
    expect(section().querySelector('.content')).toBeNull();
    expect(section().textContent).toContain('A chart behind the value.');
    expect(Element.prototype.scrollIntoView).toHaveBeenCalledWith({ block: 'nearest' });
  });

  it('takes its disabled state from its checkbox', async () => {
    fixture.componentInstance.withCheckbox.set(true);
    fixture.componentInstance.locked.set(true);
    fixture.detectChanges();

    expect(await (await checkbox()).isDisabled()).toBe(true);
    expect(section().classList.contains('disabled')).toBe(true);
    expect(section().textContent).toContain('Needs the History API.');
  });
});
