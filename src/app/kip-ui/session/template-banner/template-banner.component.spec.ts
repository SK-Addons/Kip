import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';
import { ConfigService } from '../../../core/config/config.service';
import { ToastService } from '../../../core/ui/toast.service';
import { TemplateBannerComponent } from './template-banner.component';

describe('TemplateBannerComponent', () => {
  const editing = signal<{ id: string; name: string } | null>(null);
  const doneEditing = vi.fn().mockResolvedValue(null);
  const toastShow = vi.fn();
  const render = () => {
    TestBed.configureTestingModule({ imports: [TemplateBannerComponent], providers: [
      { provide: ConfigService, useValue: { editing, doneEditing } },
      { provide: ToastService, useValue: { show: toastShow } }
    ] });
    const fixture = TestBed.createComponent(TemplateBannerComponent);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  };

  it('shows nothing out of the template mode', () => {
    editing.set(null);

    expect(render().textContent?.trim()).toBe('');
  });

  it('CF-A1 says which template is edited, and gives the profile back with Done', () => {
    editing.set({ id: 't-1', name: 'Club' });
    const banner = render();

    expect(banner.querySelector('[role="status"]')?.textContent).toContain('Editing the template “Club”.');
    banner.querySelector<HTMLButtonElement>('[data-action="done-editing"]')!.click();
    expect(doneEditing).toHaveBeenCalledOnce();
  });

  it('says so when the profile cannot be read at Done, and stays on the template', async () => {
    editing.set({ id: 't-1', name: 'Club' });
    doneEditing.mockResolvedValueOnce({ kind: 'error', status: 0 });
    const banner = render();

    banner.querySelector<HTMLButtonElement>('[data-action="done-editing"]')!.click();

    await vi.waitFor(() => expect(toastShow).toHaveBeenCalledWith(expect.stringContaining('could not be loaded'), 0, false, 'problem'));
  });
});
