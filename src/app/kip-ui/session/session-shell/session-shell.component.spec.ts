import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { provideRouter, Router } from '@angular/router';
import { SessionShellComponent } from './session-shell.component';
import { SidebarsService } from '../../../core/services/sidebars.service';
import { NotificationOverlayService } from '../../../core/services/notification-overlay.service';

describe('SessionShellComponent', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [SessionShellComponent],
      providers: [
        provideRouter([{ path: 'settings', children: [] }]),
      ],
    }).compileComponents();
  });

  it('should create the shell', () => {
    const fixture = TestBed.createComponent(SessionShellComponent);
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('takes the alarm badge away when the session ends', () => {
    const close = vi.spyOn(TestBed.inject(NotificationOverlayService), 'close');
    const fixture = TestBed.createComponent(SessionShellComponent);
    fixture.detectChanges();
    close.mockClear();

    fixture.destroy();

    expect(close).toHaveBeenCalled();
  });

  /** Shows KIP at an address, and gives a swipe over the whole app. */
  const showAt = async (url: string) => {
    const fixture = TestBed.createComponent(SessionShellComponent);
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
    expect(sidebars.notificationsOpen()).toBe(true);
    swipe(100);
    expect(sidebars.notificationsOpen()).toBe(false);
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

  it.each(['actions', 'notifications'])('opens the %s side bar with a shortcut, and closes it with Escape', name => {
    const fixture = TestBed.createComponent(SessionShellComponent);
    fixture.detectChanges();
    const bar: HTMLElement = fixture.nativeElement.querySelector(`.sidenav-${name}`);
    const isOpen = () => bar.classList.contains('mat-drawer-opened');
    const press = (target: HTMLElement, init: KeyboardEventInit) => {
      target.dispatchEvent(new KeyboardEvent('keydown', { ...init, bubbles: true }));
      fixture.detectChanges();
    };

    press(document.body, { key: name === 'actions' ? 'ArrowLeft' : 'ArrowRight', ctrlKey: true, shiftKey: true });
    expect(isOpen()).toBe(true);

    press(bar, { key: 'Escape' });
    expect(isOpen()).toBe(false);
  });
});
