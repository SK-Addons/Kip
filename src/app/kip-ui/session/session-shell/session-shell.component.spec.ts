import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { By } from '@angular/platform-browser';
import { MatSidenav } from '@angular/material/sidenav';
import { InputInUseService } from '../../../core/input/input-in-use.service';
import { provideRouter, Router } from '@angular/router';
import { SessionShellComponent } from './session-shell.component';
import { LATEST_CONFIG_VERSION } from '../../../core/config/config-file';
import { ConfigService } from '../../../core/config/config.service';
import { AuthenticationService } from '../../../core/session/authentication.service';
import { ToastService } from '../../../core/ui/toast.service';
import { ConfigWriterService } from '../../../core/config/config-writer.service';
import type { IAppConfig } from '../../../core/interfaces/app-settings.interfaces';
import { DashboardService } from '../../../core/dashboard/dashboard.service';
import { SidebarsService } from '../../../core/ui/sidebars.service';
import { NotificationOverlayService } from '../../../core/notifications/notification-overlay.service';
import { WIDGET_DEFINITIONS } from '../../../core/widget/widget-definition';

describe('SessionShellComponent', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [SessionShellComponent],
      providers: [
        { provide: WIDGET_DEFINITIONS, useValue: [] },
        provideRouter([{ path: 'settings', children: [] }]),
      ],
    }).compileComponents();
  });

  it('should create the shell', () => {
    const fixture = TestBed.createComponent(SessionShellComponent);
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('opens the first dashboard of a configuration that replaced the whole one, but not of the one it opened with', async () => {
    vi.spyOn(TestBed.inject(ConfigWriterService), 'profiles').mockReturnValue({ replaceAll: vi.fn().mockResolvedValue({ ok: true, statusCode: 200, data: null }), saveOpen: vi.fn().mockResolvedValue({ ok: true, statusCode: 200, data: null }) } as never);
    const config = TestBed.inject(ConfigService);
    const replaceWith = (id: string) =>
      config.replaceDocument({ app: { configVersion: LATEST_CONFIG_VERSION } as IAppConfig, theme: null, dashboards: [{ id, configuration: [] }] });
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

    await replaceWith('first-start');
    TestBed.createComponent(SessionShellComponent).detectChanges();
    TestBed.tick();
    expect(navigate).not.toHaveBeenCalled();

    await replaceWith('restored');
    TestBed.tick();
    expect(navigate).toHaveBeenLastCalledWith(['/dashboard', 0]);
  });

  it.each([[true, 1], [false, 0]] as const)('E6 tells that the device access ended, where no sign-in did (%s)', (ended, toasts) => {
    vi.spyOn(TestBed.inject(AuthenticationService), 'consumeDeviceAccessEnded').mockReturnValue(ended);
    const announce = vi.spyOn(TestBed.inject(ToastService), 'announce').mockImplementation(() => undefined as never);

    TestBed.createComponent(SessionShellComponent).detectChanges();

    expect(announce).toHaveBeenCalledTimes(toasts);
  });

  it('takes the floating button away when the session ends', () => {
    const close = vi.spyOn(TestBed.inject(NotificationOverlayService), 'close');
    const fixture = TestBed.createComponent(SessionShellComponent);
    fixture.detectChanges();
    close.mockClear();

    fixture.destroy();

    expect(close).toHaveBeenCalled();
  });

  let lastShell: HTMLElement;
  /** Shows KIP at an address, and gives a swipe over the whole app. */
  const showAt = async (url: string) => {
    const fixture = TestBed.createComponent(SessionShellComponent);
    lastShell = fixture.nativeElement;
    await TestBed.inject(Router).navigateByUrl(url);
    fixture.detectChanges();
    const container: HTMLElement = fixture.nativeElement.querySelector('mat-sidenav-container');
    const send = (type: string, clientX: number) =>
      container.dispatchEvent(new PointerEvent(type, { bubbles: true, isPrimary: true, pointerType: 'touch', clientX }));
    return (distance: number) => {
      fixture.detectChanges();
      send('pointerdown', 300);
      send('pointermove', 300 + distance);
      send('pointerup', 300 + distance);
    };
  };

  it('opens and closes a side bar with a swipe on a dashboard', async () => {
    const swipe = await showAt('/');
    const sidebars = TestBed.inject(SidebarsService);

    swipe(-100);
    expect(sidebars.actionsOpen()).toBe(true);
    swipe(-100);
    expect(sidebars.actionsOpen()).toBe(false);

    swipe(100);
    expect(sidebars.alertsOpen()).toBe(true);
    swipe(100);
    expect(sidebars.alertsOpen()).toBe(false);
  });

  it('opens no side bar with a swipe on another page, and closes one that is open', async () => {
    const swipe = await showAt('/settings');
    const sidebars = TestBed.inject(SidebarsService);

    swipe(-100);
    expect(sidebars.actionsOpen()).toBe(false);

    sidebars.toggleActions();
    swipe(-100);
    expect(sidebars.actionsOpen()).toBe(false);
  });

  it.each([[false, 'first-tabbable'], [true, 'menu-actions']])('gives the focus of a side bar to its main item, or to its whole panel after a touch (%s)', (touch, focus) => {
    vi.spyOn(TestBed.inject(InputInUseService), 'isTouch').mockReturnValue(touch);
    const fixture = TestBed.createComponent(SessionShellComponent);
    TestBed.inject(SidebarsService).toggleActions();
    fixture.detectChanges();

    const bar = fixture.debugElement.query(By.css('.sidenav-actions')).componentInstance as MatSidenav;
    expect(bar.autoFocus).toBe(focus);
  });

  it('closes a side bar with Escape, not the page under it, then the page', async () => {
    await showAt('/settings');
    const closePage = vi.spyOn(TestBed.inject(DashboardService), 'navigateToActive').mockReturnValue();
    const escape = (target: Element) => target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    const sidebars = TestBed.inject(SidebarsService);
    sidebars.toggleActions();
    TestBed.tick();
    const bar = lastShell.querySelector('.sidenav-actions')!;

    escape(bar);
    expect(sidebars.actionsOpen()).toBe(false);
    expect(closePage).not.toHaveBeenCalled();
    escape(document.body);
    expect(closePage).toHaveBeenCalledTimes(1);
  });

  it.each(['actions', 'alerts'])('opens the %s side bar with a shortcut, and closes it with Escape', async name => {
    const fixture = TestBed.createComponent(SessionShellComponent);
    await TestBed.inject(Router).navigateByUrl('/');
    fixture.detectChanges();
    const bar: HTMLElement = fixture.nativeElement.querySelector(`.sidenav-${name}`);
    const isOpen = () => bar.classList.contains('mat-drawer-opened');
    const press = (target: HTMLElement, init: KeyboardEventInit) => {
      target.dispatchEvent(new KeyboardEvent('keydown', { ...init, bubbles: true, cancelable: true }));
      fixture.detectChanges();
    };

    press(document.body, { key: name === 'actions' ? 'ArrowLeft' : 'ArrowRight' });
    expect(isOpen()).toBe(true);

    press(bar, { key: 'Escape' });
    expect(isOpen()).toBe(false);
  });
});
