import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { BehaviorSubject, Observable, Subject } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DashboardService } from '../../../core/dashboard/dashboard.service';
import { RemoteDisplaysService } from '../../../core/dashboard/remote-displays.service';
import type { IKipDisplayInfo, IKipDisplayScreen } from '../../../core/interfaces/app-interfaces';
import { AuthenticationService } from '../../../core/session/authentication.service';
import { ensureTestIconsReady } from '../../../../test-helpers/icon-test-utils';
import { RemoteControlComponent } from './remote-control.component';

const HELM: IKipDisplayInfo = { displayId: 'helm', displayName: 'Helm' };
const MAST: IKipDisplayInfo = { displayId: 'mast', displayName: 'Mast' };
const SCREENS: IKipDisplayScreen = [
  { id: '1', name: 'Navigation', icon: 'dashboard-dashboard' },
  { id: '2', name: 'Engines', icon: 'dashboard-dashboard' }
];

describe('RemoteControlComponent', () => {
  let fixture: ComponentFixture<RemoteControlComponent>;
  let element: HTMLElement;
  const canWrite = signal(true);
  const showScreen = vi.fn<(displayId: string, screenIdx: number) => Observable<boolean>>();
  let answer$: Subject<boolean>;
  const screens = vi.fn<(displayId: string) => Observable<IKipDisplayScreen>>();
  let displays$: BehaviorSubject<IKipDisplayInfo[]>;
  let screens$: BehaviorSubject<IKipDisplayScreen>;
  let active$: BehaviorSubject<number | null>;

  const tiles = () => [...element.querySelectorAll<HTMLElement>('tile-large-icon [role=button]')];
  const shown = () => tiles().filter(tile => tile.getAttribute('aria-current')).map(tile => tile.textContent?.trim());

  beforeEach(async () => {
    canWrite.set(true);
    answer$ = new Subject();
    showScreen.mockReset().mockReturnValue(answer$);
    displays$ = new BehaviorSubject([HELM, MAST]);
    screens$ = new BehaviorSubject(SCREENS);
    active$ = new BehaviorSubject<number | null>(0);
    screens.mockReset().mockReturnValue(screens$);
    TestBed.configureTestingModule({
      imports: [RemoteControlComponent],
      providers: [
        { provide: RemoteDisplaysService, useValue: { displays$, screens, activeScreen: () => active$, showScreen } },
        { provide: AuthenticationService, useValue: { canWrite } },
        { provide: DashboardService, useValue: {} } // for the page header
      ]
    });
    ensureTestIconsReady();
    fixture = TestBed.createComponent(RemoteControlComponent);
    element = fixture.nativeElement;
    await fixture.whenStable();
  });

  it('shows the dashboards of the first display, and marks the one it shows', () => {
    expect(screens).toHaveBeenCalledExactlyOnceWith('helm');
    expect(tiles().map(tile => tile.textContent?.trim())).toEqual(['Navigation', 'Engines']);
    expect(shown()).toEqual(['Navigation']);
    expect(element.querySelector('.settings-warning')).toBeNull();
  });

  it('keeps the chosen display while it is there, then goes back to the first one', async () => {
    const mast = [...element.querySelectorAll<HTMLButtonElement>('mat-nav-list button')].find(button => button.textContent?.includes('Mast'));
    mast?.click();
    await fixture.whenStable();
    expect(screens).toHaveBeenLastCalledWith('mast');

    displays$.next([{ displayId: 'bow', displayName: 'Bow' }, HELM, MAST]);
    await fixture.whenStable();
    expect(screens).toHaveBeenLastCalledWith('mast');

    displays$.next([HELM]);
    await fixture.whenStable();
    expect(screens).toHaveBeenLastCalledWith('helm');
  });

  it('asks for the dashboard touched and marks it at once, then follows the display', async () => {
    tiles()[1].click();
    await fixture.whenStable();
    expect(showScreen).toHaveBeenCalledExactlyOnceWith('helm', 1);
    expect(shown()).toEqual(['Engines']);

    active$.next(0);
    await fixture.whenStable();
    expect(shown()).toEqual(['Navigation']);
  });

  it('marks again what the display shows when the server refuses', async () => {
    tiles()[1].click();
    await fixture.whenStable();
    expect(shown()).toEqual(['Engines']);

    answer$.next(false);
    await fixture.whenStable();

    expect(shown()).toEqual(['Navigation']);
  });

  it('keeps a later choice when an earlier one is refused', async () => {
    active$.next(null);
    const first = new Subject<boolean>();
    showScreen.mockReturnValueOnce(first);
    tiles()[0].click();
    await fixture.whenStable();
    tiles()[1].click();
    await fixture.whenStable();

    first.next(false);
    await fixture.whenStable();

    expect(shown()).toEqual(['Engines']);
  });

  it('D16 says which access it needs, in place of the displays, for a session that may not change data', async () => {
    canWrite.set(false);
    await fixture.whenStable();

    expect(element.querySelector('.settings-warning')?.textContent).toContain('Read/Write');
    expect(element.querySelector('mat-nav-list')).toBeNull();
    expect(tiles()).toEqual([]);
  });
});
