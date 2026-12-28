import { TestBed } from '@angular/core/testing';
import { MatDialogRef } from '@angular/material/dialog';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ConfigurationUploadComponent } from './configuration-upload.component';

describe('ConfigurationUploadComponent', () => {
  const close = vi.fn();
  const render = (inputs: Record<string, unknown>) => {
    TestBed.configureTestingModule({ imports: [ConfigurationUploadComponent], providers: [{ provide: MatDialogRef, useValue: { close } }] });
    const fixture = TestBed.createComponent(ConfigurationUploadComponent);
    for (const [name, value] of Object.entries({ file: 'race.json', kind: 'KIP profile', taken: ['Cruise', 'Race'], ...inputs })) fixture.componentRef.setInput(name, value);
    fixture.detectChanges();
    return fixture;
  };
  const text = (fixture: ReturnType<typeof render>) => (fixture.nativeElement as HTMLElement).textContent ?? '';

  beforeEach(() => close.mockClear());

  it('CF-B5 uploads under a free name', () => {
    const fixture = render({ name: 'Fleet' });

    expect(fixture.componentInstance.actionLabel()).toBe('Upload');
    expect(fixture.componentInstance.alternativeLabel()).toBeNull();
    fixture.componentInstance.submit();
    expect(close).toHaveBeenCalledWith({ name: 'Fleet' });
  });

  it('CF-B5 offers Replace or Keep both for a name in use, and says when it is the one open', () => {
    const fixture = render({ name: 'race', shown: 'Race' });

    expect(text(fixture)).toContain('A profile named “Race” already exists. It is the one open now.');
    expect(fixture.componentInstance.actionLabel()).toBe('Keep both');
    expect(fixture.componentInstance.alternativeLabel()).toBe('Replace');
    fixture.componentInstance.alternative();
    expect(close).toHaveBeenCalledWith({ name: 'race', choice: 'replace' });
  });

  it('sends with Enter in the name, without leaving the page', () => {
    const fixture = render({ name: 'Fleet' });
    const form = (fixture.nativeElement as HTMLElement).querySelector('form')!;

    const submitted = new Event('submit', { cancelable: true });
    form.dispatchEvent(submitted);

    expect(submitted.defaultPrevented).toBe(true);
    expect(close).toHaveBeenCalledWith({ name: 'Fleet' });
  });

  it('CF-U2 says a configuration of an earlier KIP will be updated', () => {
    expect(text(render({ name: 'Old', older: true }))).toContain('This configuration is from an earlier version of KIP. It will be updated.');
  });

  it('tells why KIP cannot use a file, with only OK', () => {
    const fixture = render({ kind: '', refused: 'This file is not a KIP configuration.' });

    expect(text(fixture)).toContain('This file is not a KIP configuration.');
    expect(fixture.componentInstance.actionLabel()).toBe('OK');
    expect((fixture.nativeElement as HTMLElement).querySelector('input')).toBeNull();
  });
});
