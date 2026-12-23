import { inject, Service } from '@angular/core';
import { toObservable } from '@angular/core/rxjs-interop';
import { combineLatest, defer, filter, finalize, map, Observable, of, scan, startWith, take } from 'rxjs';
import { LocalConfigService } from '../config/local-config.service';
import { DataService, IPathUpdate } from '../data/data.service';
import type { IKipDisplayInfo, IKipDisplayScreen, IKipScreenItem } from '../interfaces/app-interfaces';
import { SignalkRequestsService } from '../signalk/signalk-requests.service';
import { RemoteDashboardsService } from './remote-dashboards.service';

type TDisplays = Readonly<Record<string, IKipDisplayInfo>>;

const DISPLAYS_PATH = 'self.displays';

/**
 * The other KIP displays that this one can control: which ones there are, their dashboards, and the request to show
 * another one. `RemoteDashboardsService` is the other side: what this display shares, and the requests it follows.
 */
@Service({ autoProvided: false })
export class RemoteDisplaysService {
  private readonly data = inject(DataService);
  private readonly remoteDashboards = inject(RemoteDashboardsService);
  private readonly requests = inject(SignalkRequestsService);
  /** This display's id: a reset of its connection gives it a new one. */
  private readonly ownId = toObservable(inject(LocalConfigService).kipUUID);

  /** The other displays that share their dashboards, sorted by name; those without a name come last. Reads the server's data while subscribed. */
  public readonly displays$: Observable<IKipDisplayInfo[]> = combineLatest([
    this.data.subscribePathTree(`${DISPLAYS_PATH}.*`).pipe(
      scan((displays, { path, update }) => withDisplayUpdate(displays, path, update.data.value), {} as TDisplays),
      startWith({} as TDisplays)
    ),
    this.ownId
  ]).pipe(
    map(([displays, ownId]) => Object.values(displays).filter(display => display.displayId !== ownId).sort(byName))
  );

  /**
   * The dashboards of a display, in its order. Entries that KIP cannot show are left out.
   *
   * @param displayId The display's id.
   * @returns The dashboards, then again at each change; empty when the display shares none.
   * @example remoteDisplays.screens('881d9185-426e-4dc3-bb95-ed58b81392c1').subscribe(screens => …);
   */
  public screens(displayId: string): Observable<IKipDisplayScreen> {
    return this.read(`${DISPLAYS_PATH}.${displayId}`).pipe(
      map(update => {
        const screens = (update.data.value as { screens?: unknown } | null)?.screens;
        return Array.isArray(screens) ? screens.filter(isScreen) : [];
      })
    );
  }

  /**
   * The dashboard that a display shows.
   *
   * @param displayId The display's id.
   * @returns Its index in `screens()`, or `null` when it is not known.
   * @example remoteDisplays.activeScreen('881d9185-426e-4dc3-bb95-ed58b81392c1').subscribe(index => …);
   */
  public activeScreen(displayId: string): Observable<number | null> {
    return this.read(`${DISPLAYS_PATH}.${displayId}.screenIndex`).pipe(
      map(({ data: { value } }) => typeof value === 'number' ? value : null)
    );
  }

  /**
   * Asks a display to show another of its dashboards. If the server refuses, a message tells the user why.
   *
   * @param displayId The display's id.
   * @param screenIdx The dashboard's index in `screens()`.
   * @returns The server's answer, once: true when it took the request, false when it refused it or nothing was sent.
   * The request is sent at the call, not at the subscription.
   * @example remoteDisplays.showScreen(displayId, 2).subscribe(accepted => …);
   */
  public showScreen(displayId: string, screenIdx: number): Observable<boolean> {
    const requestId = this.remoteDashboards.requestActiveScreen(displayId, screenIdx, 'Remote Control');
    if (!requestId) return of(false);
    return this.requests.subscribeRequest().pipe(
      filter(request => request.requestId === requestId),
      take(1),
      map(request => request.statusCode === 200)
    );
  }

  /** A path's updates, released when the subscription ends. */
  private read(path: string): Observable<IPathUpdate> {
    return defer(() => this.data.subscribePath(path, 'default').pipe(finalize(() => this.data.unsubscribePath(path, 'default'))));
  }
}

/**
 * The displays after an update of a path under `self.displays`. Only a display's own path counts: it has a value while
 * the display shares its dashboards. The paths under it can be written after it left.
 */
function withDisplayUpdate(displays: TDisplays, path: string, value: unknown): TDisplays {
  const displayId = path.match(/^self\.displays\.([^.]+)$/)?.[1];
  if (!displayId) return displays;

  if (value === null || value === undefined) {
    return Object.fromEntries(Object.entries(displays).filter(([id]) => id !== displayId));
  }

  const name = (value as { displayName?: unknown }).displayName;
  const displayName = typeof name === 'string' || name === null ? name : displays[displayId]?.displayName ?? null;
  return { ...displays, [displayId]: { displayId, displayName } };
}

function byName(a: IKipDisplayInfo, b: IKipDisplayInfo): number {
  const nameA = (a.displayName ?? '').toLowerCase();
  const nameB = (b.displayName ?? '').toLowerCase();
  if (nameA && nameB) return nameA.localeCompare(nameB);
  if (nameA) return -1;
  if (nameB) return 1;
  return a.displayId.localeCompare(b.displayId);
}

function isScreen(screen: unknown): screen is IKipScreenItem {
  if (!screen || typeof screen !== 'object') return false;
  const { id, name, icon } = screen as Partial<Record<keyof IKipScreenItem, unknown>>;
  return typeof id === 'string' && typeof name === 'string' && typeof icon === 'string';
}
