import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { BehaviorSubject, Subject } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LocalConfigService } from '../config/local-config.service';
import { DataService } from '../data/data.service';
import type { IKipDisplayInfo, IKipDisplayScreen } from '../interfaces/app-interfaces';
import { SignalkRequestsService } from '../signalk/signalk-requests.service';
import { RemoteDashboardsService } from './remote-dashboards.service';
import { RemoteDisplaysService } from './remote-displays.service';

describe('RemoteDisplaysService', () => {
  const kipUUID = signal('own');
  const requestActiveScreen = vi.fn<(displayId: string, screenIdx: number | null, errorLabel?: string) => string | null>();
  let answers: Subject<{ requestId: string; statusCode: number }>;
  let tree: Subject<{ path: string; update: { data: { value: unknown } } }>;
  let path$: BehaviorSubject<{ data: { value: unknown } }>;
  let data: { subscribePathTree: () => typeof tree; subscribePath: ReturnType<typeof vi.fn>; unsubscribePath: ReturnType<typeof vi.fn> };
  let service: RemoteDisplaysService;

  const receive = (path: string, value: unknown) => tree.next({ path: `self.displays.${path}`, update: { data: { value } } });

  beforeEach(() => {
    kipUUID.set('own');
    requestActiveScreen.mockReset().mockReturnValue('request-1');
    answers = new Subject();
    tree = new Subject();
    path$ = new BehaviorSubject<{ data: { value: unknown } }>({ data: { value: null } });
    data = { subscribePathTree: () => tree, subscribePath: vi.fn(() => path$), unsubscribePath: vi.fn() };
    TestBed.configureTestingModule({
      providers: [
        { provide: DataService, useValue: data },
        { provide: LocalConfigService, useValue: { kipUUID } },
        { provide: RemoteDashboardsService, useValue: { requestActiveScreen } },
        { provide: SignalkRequestsService, useValue: { subscribeRequest: () => answers } }
      ]
    });
    service = TestBed.inject(RemoteDisplaysService);
  });

  describe('the other displays', () => {
    let displays: IKipDisplayInfo[];
    const names = () => displays.map(display => display.displayName);

    beforeEach(() => {
      service.displays$.subscribe(list => displays = list);
      TestBed.tick();
    });

    it('are sorted by name, without this display', () => {
      receive('b', { displayName: 'mast' });
      receive('own', { displayName: 'Here' });
      receive('a', { displayName: 'Helm' });

      expect(names()).toEqual(['Helm', 'mast']);
    });

    it('follow a new id of this display', () => {
      receive('own', { displayName: 'Here' });
      receive('a', { displayName: 'Helm' });

      kipUUID.set('a');
      TestBed.tick();

      expect(names()).toEqual(['Here']);
    });

    it('keep their name when only the dashboard they show changes, and take a new name', () => {
      receive('a', { displayName: 'Helm' });
      receive('a.screenIndex', 2);
      expect(names()).toEqual(['Helm']);

      receive('a', { displayName: 'Mast' });
      expect(names()).toEqual(['Mast']);
    });

    it('leave when they share nothing any more', () => {
      receive('a', { displayName: 'Helm' });
      receive('a', null);

      expect(displays).toEqual([]);
    });

    it('do not come back when a value under their path is cleared after they left', () => {
      receive('a', { displayName: 'Helm' });
      receive('a', null);
      receive('a.activeScreen', null);

      expect(displays).toEqual([]);
    });
  });

  it('gives the dashboards of a display, without the entries it cannot show', () => {
    const seen: IKipDisplayScreen[] = [];
    service.screens('a').subscribe(screens => seen.push(screens));
    const nav = { id: '1', name: 'Navigation', icon: 'sailing' };

    path$.next({ data: { value: { screens: [nav, { id: '2' }, null] } } });

    expect(data.subscribePath).toHaveBeenCalledExactlyOnceWith('self.displays.a', 'default');
    expect(seen).toEqual([[], [nav]]);
  });

  it('gives the dashboard a display shows, or null', () => {
    const seen: (number | null)[] = [];
    service.activeScreen('a').subscribe(index => seen.push(index));

    path$.next({ data: { value: 0 } });

    expect(seen).toEqual([null, 0]);
  });

  it('releases each path once, when its reader leaves', () => {
    const screens = service.screens('a').subscribe();
    const active = service.activeScreen('a').subscribe();
    expect(data.unsubscribePath).not.toHaveBeenCalled();

    screens.unsubscribe();
    active.unsubscribe();

    expect(data.unsubscribePath.mock.calls).toEqual([['self.displays.a', 'default'], ['self.displays.a.screenIndex', 'default']]);
  });

  describe('asking a display to show a dashboard', () => {
    it.each([[200, true], [403, false], [405, false]])('says once whether the server took it (%i: %s)', (statusCode, accepted) => {
      const seen: boolean[] = [];
      service.showScreen('a', 2).subscribe(answer => seen.push(answer));
      expect(requestActiveScreen).toHaveBeenCalledExactlyOnceWith('a', 2, 'Remote Control');

      answers.next({ requestId: 'other', statusCode: 500 });
      expect(seen).toEqual([]);

      answers.next({ requestId: 'request-1', statusCode });
      expect(seen).toEqual([accepted]);
    });

    it('answers no when nothing was sent', () => {
      requestActiveScreen.mockReturnValue(null);
      const seen: boolean[] = [];

      service.showScreen('a', 2).subscribe(answer => seen.push(answer));

      expect(seen).toEqual([false]);
    });
  });
});
