import { Component, ElementRef, inject, computed, viewChild, viewChildren } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { DashboardService } from '../../../core/services/dashboard.service';
import { AppService } from '../../../core/services/app-service';
import { LargeIconTile, TileLargeIconComponent } from '../../shared/tile-large-icon/tile-large-icon.component';
import { ScreenService } from '../../../core/services/screen.service';
import { SidebarsService } from '../../../core/services/sidebars.service';
import { SettingsService } from '../../../core/services/settings.service';
import { Router } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';

interface MenuActionItem extends LargeIconTile {
  id: number;
  active: boolean;
  pinned: boolean;
  svgIcon: string;
  iconSize: number;
  label: string;
}

@Component({
  selector: 'menu-actions',
  standalone: true,
  imports: [MatIconModule, MatButtonModule, TileLargeIconComponent],
  templateUrl: './menu-actions.component.html',
  styleUrl: './menu-actions.component.scss'
})

export class MenuActionsComponent {
  private readonly sidebars = inject(SidebarsService);
  private readonly _router = inject(Router);
  protected readonly screen = inject(ScreenService);
  protected dashboard = inject(DashboardService);
  protected app = inject(AppService);
  private _settings = inject(SettingsService);
  private readonly _tileContainer = viewChild.required<ElementRef<HTMLElement>>('tileContainer');
  private readonly _tiles = viewChildren<unknown, ElementRef<HTMLElement>>('tile', { read: ElementRef });
  protected isAutoNightMode = toSignal(this._settings.getAutoNightModeAsO(), { requireSync: true });

  protected readonly menuItems = computed<MenuActionItem[]>(() => {
    const dashboards = this.dashboard.dashboards();
    const activeIdx = this.dashboard.activeDashboard();
    return dashboards.map((d, i) => ({
      id: Number(d.id),
      active: i === activeIdx,
      pinned: false, // or your own logic
      svgIcon: d.icon || 'dashboard-dashboard', // or use d.icon if available
      iconSize: 60,
      label: d.name || `Dashboard ${i + 1}`
    }));
  });

  /**
   * Scrolls the list to put the active dashboard in the middle, or as near as the ends of the list allow.
   * Call it when the sidebar starts to open: the list has no size while the sidebar is closed.
   * @example
   * <mat-sidenav (openedStart)="menuActions.centerActiveTile()">
   */
  public centerActiveTile(): void {
    const list = this._tileContainer().nativeElement;
    const tile = this._tiles()[this.dashboard.activeDashboard() ?? 0]?.nativeElement;
    if (!tile) return;
    // Not scrollIntoView(): it would also scroll the page to the sidebar, which is still out of the screen.
    list.scrollTo({ top: tile.offsetTop - (list.clientHeight - tile.offsetHeight) / 2, behavior: 'instant' });
  }

  protected onActionItem(action: string): void {
    this.sidebars.close();
    switch (action) {
      case 'toggleFullScreen':
        this.screen.toggleFullScreen();
        break;
      case 'settings':
        this._router.navigate(['/settings']);
        break;
      case 'layout':
        this.dashboard.setEditMode(true);
        break;
      case 'nightMode':
        this.app.toggleNightMode();
        break;
      default:
        break;
    }
  }

  protected navigateToDashboard(dashboardId: number): void {
    this.sidebars.close();
    this._router.navigate([`dashboard/${dashboardId}`]);
  }
}
