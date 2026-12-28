import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ConfigService } from '../../../core/config/config.service';
import { DashboardService } from '../../../core/dashboard/dashboard.service';
import { ToastService } from '../../../core/ui/toast.service';
import { TemplateBannerComponent } from './template-banner.component';

describe('TemplateBannerComponent', () => {
  const editing = signal<{ id: string; name: string } | null>(null);
  const doneEditing = vi.fn().mockResolvedValue(null);
  const toastShow = vi.fn();
  const navigate = vi.fn().mockResolvedValue(true);
  const activeDashboard = signal<number | null>(3);
  const render = () => {
    TestBed.configureTestingModule({ imports: [TemplateBannerComponent], providers: [
      { provide: ConfigService, useValue: { editing, doneEditing } },
      { provide: ToastService, useValue: { show: toastShow } },
      { provide: Router, useValue: { navigate } },
      { provide: DashboardService, useValue: { activeDashboard } }
    ] });
    const fixture = TestBed.createComponent(TemplateBannerComponent);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  };

  beforeEach(() => vi.clearAllMocks());

  it('shows nothing out of the template mode', () => {
    editing.set(null);

    expect(render().textContent?.trim()).toBe('');
  });

  it('CF-A1 says which template is edited, and Done gives the profile back on Configurations › Templates', async () => {
    editing.set({ id: 't-1', name: 'Club' });
    doneEditing.mockResolvedValueOnce({ kind: 'loaded' });
    const banner = render();

    expect(banner.querySelector('[role="status"]')?.textContent).toContain('Editing the template “Club”.');
    banner.querySelector<HTMLButtonElement>('[data-action="done-editing"]')!.click();

    expect(doneEditing).toHaveBeenCalledExactlyOnceWith({ opensFirst: false });
    await vi.waitFor(() => expect(navigate).toHaveBeenCalledWith(['/options', 'configurations'], { queryParams: { view: 'templates' } }));
    expect(activeDashboard()).toBe(0);
  });

  it('says so when the profile cannot be read at Done, and stays on the template', async () => {
    editing.set({ id: 't-1', name: 'Club' });
    doneEditing.mockResolvedValueOnce({ kind: 'error', status: 0 });
    const banner = render();

    banner.querySelector<HTMLButtonElement>('[data-action="done-editing"]')!.click();

    await vi.waitFor(() => expect(toastShow).toHaveBeenCalledWith(expect.stringContaining('could not be loaded'), 0, false, 'problem'));
    expect(navigate).not.toHaveBeenCalled();
  });
});
