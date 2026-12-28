import { TestBed } from '@angular/core/testing';
import { MatDialogRef } from '@angular/material/dialog';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ConfigurationNameComponent } from './configuration-name.component';

describe('ConfigurationNameComponent', () => {
  const close = vi.fn();

  const render = (inputs: Record<string, unknown> = {}) => {
    TestBed.configureTestingModule({ imports: [ConfigurationNameComponent], providers: [{ provide: MatDialogRef, useValue: { close } }] });
    const fixture = TestBed.createComponent(ConfigurationNameComponent);
    for (const [name, value] of Object.entries({ taken: ['Race'], ...inputs })) fixture.componentRef.setInput(name, value);
    fixture.detectChanges();
    return fixture;
  };
  const type = (fixture: ReturnType<typeof render>, value: string) => {
    const input = (fixture.nativeElement as HTMLElement).querySelector('input')!;
    input.value = value;
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  };

  beforeEach(() => close.mockClear());

  it('CF-S2 cannot be sent without a name, spaces only included', () => {
    const fixture = render();

    type(fixture, '   ');
    fixture.componentInstance.submit();

    expect(fixture.componentInstance.canSubmit()).toBe(false);
    expect(close).not.toHaveBeenCalled();
  });

  it('CF-S2 says at once that a name is in use', () => {
    const fixture = render();

    type(fixture, ' race');

    expect((fixture.nativeElement as HTMLElement).querySelector('mat-error')?.textContent).toBe('This name is already in use.');
    expect(fixture.componentInstance.canSubmit()).toBe(false);
  });

  it('CF-B3 gives back the name, trimmed, and what to start from', () => {
    const fixture = render({ sources: [{ value: 'empty', label: 'None' }, { value: 'demo', label: 'Demo' }] });

    type(fixture, ' Cruise ');
    fixture.componentInstance.submit();

    expect(close).toHaveBeenCalledWith({ name: 'Cruise', source: 'empty' });
  });
});
