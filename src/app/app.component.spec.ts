import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { BehaviorSubject } from 'rxjs';
import { activationPromptMessage, AppComponent } from './app.component';
import { SidebarsService } from './core/services/sidebars.service';
import { AppNetworkInitService } from './core/services/app-initNetwork.service';
import { provideRouter, Router } from '@angular/router';

describe('AppComponent', () => {
  const appNetworkInitServiceStub = {
    bootstrapStatus$: new BehaviorSubject<'starting' | 'ready' | 'degraded'>('ready'),
    bootstrapIssue$: new BehaviorSubject({ reason: 'none' }),
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AppComponent],
      providers: [
        { provide: AppNetworkInitService, useValue: appNetworkInitServiceStub },
        provideRouter([{ path: 'settings', children: [] }]),
      ],
    }).compileComponents();
  });

  it('should create the app', () => {
    const fixture = TestBed.createComponent(AppComponent);
    const app = fixture.componentInstance;
    expect(app).toBeTruthy();
  });

  /** Shows KIP at an address, and gives a swipe over the whole app. */
  const showAt = async (url: string) => {
    const fixture = TestBed.createComponent(AppComponent);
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
    const fixture = TestBed.createComponent(AppComponent);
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

describe('activationPromptMessage', () => {
  it.each([
    [[], null],
    [['sound'], 'Your browser requires a tap or click to play sounds. Close this message to turn them on.'],
    [['screen'], 'Your browser requires a tap or click to keep the screen on. Close this message to turn it on.'],
    [['screen', 'sound'], 'Your browser requires a tap or click to play sounds and keep the screen on. Close this message to turn them on.'],
    [['sound', 'screen', 'sound'], 'Your browser requires a tap or click to play sounds and keep the screen on. Close this message to turn them on.']
  ] as const)('%j', (needs, expected) => {
    expect(activationPromptMessage(needs)).toBe(expected);
  });
});
