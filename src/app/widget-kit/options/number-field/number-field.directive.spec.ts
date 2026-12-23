import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { form, FormField, max } from '@angular/forms/signals';
import { describe, expect, it } from 'vitest';
import { NumberFieldDirective } from './number-field.directive';

@Component({ template: '<input type="number" kipNumberField [formField]="form" />', imports: [FormField, NumberFieldDirective] })
class HostComponent {
  public readonly value = signal<number | null>(1000);
  public readonly form = form(this.value, field => max(field, 5000));
}

describe('NumberFieldDirective', () => {
  const setup = async (saved?: unknown) => {
    const fixture = TestBed.createComponent(HostComponent);
    if (saved !== undefined) fixture.componentInstance.value.set(saved as number);
    await fixture.whenStable();
    const input = (fixture.nativeElement as HTMLElement).querySelector('input')!;
    const type = async (text: string) => {
      input.value = text;
      input.dispatchEvent(new Event('input'));
      await fixture.whenStable();
    };
    return { host: fixture.componentInstance, input, type, fixture };
  };

  it('leaves the text alone while the user types', async () => {
    const { host, input, type } = await setup();

    await type('000');

    expect(input.value).toBe('000');
    expect(host.value()).toBe(0);
  });

  it('gives null for an empty field', async () => {
    const { host, type } = await setup();

    await type('');

    expect(host.value()).toBeNull();
  });

  it('shows a value changed elsewhere', async () => {
    const { host, input, fixture } = await setup();

    host.value.set(20);
    await fixture.whenStable();

    expect(input.value).toBe('20');
  });

  it('gives a number, held to its limits, when the saved value is text', async () => {
    const { host, input, type } = await setup('500');
    expect(input.value).toBe('500');

    await type('9000');

    expect(host.value()).toBe(9000);
    expect(host.form().invalid()).toBe(true);
  });
});
