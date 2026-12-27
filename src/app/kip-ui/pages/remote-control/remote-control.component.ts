import { Component, computed, DestroyRef, inject, linkedSignal } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { MatIconModule } from '@angular/material/icon';
import { SettingsWarningComponent } from '../../shared/settings-warning/settings-warning.component';
import { MatListModule } from '@angular/material/list';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSidenavModule } from '@angular/material/sidenav';
import { map, of, startWith, switchMap } from 'rxjs';
import { RemoteDisplaysService } from '../../../core/dashboard/remote-displays.service';
import type { IKipDisplayInfo } from '../../../core/interfaces/app-interfaces';
import { AuthenticationService } from '../../../core/session/authentication.service';
import { PageContentDirective } from '../../shared/page-content/page-content.directive';
import { PageHeaderComponent } from '../../shared/page-header/page-header.component';
import { TileLargeIconComponent } from '../../shared/tile-large-icon/tile-large-icon.component';

@Component({
  selector: 'remote-control',
  imports: [PageHeaderComponent, PageContentDirective, MatSidenavModule, MatListModule, MatProgressSpinnerModule, TileLargeIconComponent, MatIconModule, SettingsWarningComponent],
  templateUrl: './remote-control.component.html',
  styleUrl: './remote-control.component.scss'
})
export class RemoteControlComponent {
  private readonly remoteDisplays = inject(RemoteDisplaysService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly pageTitle = 'Remote Control';
  protected readonly canWrite = inject(AuthenticationService).canWrite;
  protected readonly displays = toSignal(this.remoteDisplays.displays$, { initialValue: [] });
  /** The display whose dashboards show: the user's choice while it is there, else the first one. */
  protected readonly selectedDisplayId = linkedSignal<IKipDisplayInfo[], string | null>({
    source: this.displays,
    computation: (displays, previous) =>
      displays.find(display => display.displayId === previous?.value)?.displayId ?? displays[0]?.displayId ?? null
  });

  private readonly selectedDisplayId$ = toObservable(this.selectedDisplayId);
  /** The dashboards of the selected display; `null` until they are read. */
  protected readonly screens = toSignal(this.selectedDisplayId$.pipe(
    switchMap(id => id ? this.remoteDisplays.screens(id).pipe(startWith(null)) : of([]))
  ), { initialValue: [] });
  protected readonly screensLoading = computed(() => this.screens() === null);

  /** What the display says it shows. A new object each time, so each answer replaces what the user chose here. */
  private readonly reportedScreen = toSignal(this.selectedDisplayId$.pipe(
    switchMap(id => id ? this.remoteDisplays.activeScreen(id).pipe(startWith(null)) : of(null)),
    map(index => ({ index }))
  ), { initialValue: { index: null } });
  /** The dashboard marked as shown: the user's choice at once, then what the display says. */
  protected readonly activeScreenIdx = linkedSignal(() => this.reportedScreen().index);

  protected setActiveScreen(screenIdx: number): void {
    const displayId = this.selectedDisplayId();
    if (!displayId) return;

    this.activeScreenIdx.set(screenIdx);
    this.remoteDisplays.showScreen(displayId, screenIdx).pipe(takeUntilDestroyed(this.destroyRef)).subscribe(accepted => {
      // Refused: back to what the display shows, unless the user chose something else meanwhile.
      const stillChosen = this.selectedDisplayId() === displayId && this.activeScreenIdx() === screenIdx;
      if (!accepted && stillChosen) this.activeScreenIdx.set(this.reportedScreen().index);
    });
  }
}
