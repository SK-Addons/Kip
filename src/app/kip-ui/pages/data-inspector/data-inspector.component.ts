import { Component, DestroyRef, ElementRef, computed, effect, inject, linkedSignal, signal, untracked, viewChild, ViewContainerRef } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { NgTemplateOutlet } from '@angular/common';
import { BreakpointObserver, Breakpoints } from '@angular/cdk/layout';
import { Clipboard } from '@angular/cdk/clipboard';
import { MatBottomSheet, MatBottomSheetRef } from '@angular/material/bottom-sheet';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatChipsModule } from '@angular/material/chips';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatMenuModule } from '@angular/material/menu';
import { MatPaginatorIntl, MatPaginatorModule, type PageEvent } from '@angular/material/paginator';
import { MatTableModule } from '@angular/material/table';
import { MatSidenavModule } from '@angular/material/sidenav';
import { MatTooltipModule } from '@angular/material/tooltip';
import { Subject, asyncScheduler } from 'rxjs';
import { debounceTime, map, throttleTime } from 'rxjs/operators';
import { KipResizeObserverDirective } from '../../../core/utils/kip-resize-observer.directive';
import { DataService } from '../../../core/data/data.service';
import { UnitsService, type IConversionPathList } from '../../../core/data/units.service';
import { ToastService } from '../../../core/ui/toast.service';
import { ChipRowComponent } from '../../shared/chip-row/chip-row.component';
import { PageHeaderComponent } from '../../shared/page-header/page-header.component';
import { PageContentDirective } from '../../shared/page-content/page-content.directive';
import { StaleReadingDirective } from '../../../widget-kit/stale/stale-reading.directive';
import {
  INSPECTOR_COLUMNS, INSPECTOR_FILTERS, KIP_PATH_TYPES, filterCounts, filterPaths, kindIcon, pageOf, tableLayout, toInspectorPath, toListItems,
  type InspectorContext, type InspectorFilter, type InspectorListItem, type InspectorPath, type KipPathType
} from './data-inspector.model';
import { copyPathToClipboard, inspectorValueParts } from './inspector-format';
import { inspectorPaginatorIntl } from './inspector-paginator-intl';
import { PathDetailsComponent } from './path-details/path-details.component';
import { PathDetailsSheetComponent, type PathDetailsSheetData } from './path-details/path-details-sheet.component';

/**
 * The Data Inspector: every Signal K path KIP receives, in a table grouped under each parent path,
 * with a search, filter chips that add up, pages, and a details panel for the path chosen (a side
 * drawer, or a bottom sheet on a phone).
 */
@Component({
  selector: 'data-inspector',
  templateUrl: './data-inspector.component.html',
  styleUrl: './data-inspector.component.scss',
  imports: [
    NgTemplateOutlet, ChipRowComponent, PageHeaderComponent, PageContentDirective, MatButtonModule, MatButtonToggleModule, MatChipsModule, MatFormFieldModule, MatIconModule,
    MatInputModule, MatMenuModule, MatPaginatorModule, MatSidenavModule, MatTableModule, MatTooltipModule,
    StaleReadingDirective, PathDetailsComponent, KipResizeObserverDirective
  ],
  providers: [{ provide: MatPaginatorIntl, useFactory: inspectorPaginatorIntl }],
  host: { '(keydown.escape)': 'onEscape($event)' }
})
export class DataInspectorComponent {
  private readonly dataService = inject(DataService);
  private readonly units = inject(UnitsService);
  private readonly bottomSheet = inject(MatBottomSheet);
  private readonly viewContainerRef = inject(ViewContainerRef);
  private readonly clipboard = inject(Clipboard);
  private readonly toast = inject(ToastService);
  private readonly tableScroll = viewChild<ElementRef<HTMLElement>>('tableScroll');

  protected readonly pageTitle = 'Data Inspector';
  protected readonly filterChips = INSPECTOR_FILTERS;
  protected readonly types = KIP_PATH_TYPES;
  protected readonly pageSizes = [25, 50, 100, 250];
  protected readonly kindIcon = kindIcon;

  private readonly entries = signal<InspectorPath[]>([]);
  private readonly searchInput = new Subject<string>();
  protected readonly search = signal('');
  protected readonly type = signal<KipPathType | null>(null);
  protected readonly filters = signal<ReadonlySet<InspectorFilter>>(new Set());
  protected readonly context = signal<InspectorContext>('self');
  protected readonly descending = signal(false);
  protected readonly ariaSort = computed(() => this.descending() ? 'descending' : 'ascending');
  /** Open groups; all start folded. */
  private readonly expanded = signal<ReadonlySet<string>>(new Set());
  protected readonly selectedPath = signal<string | null>(null);
  /** The page chosen; a new search or filter starts on the first page again. */
  protected readonly pageIndex = linkedSignal({ source: () => this.query(), computation: () => 0 });
  /** Groups per page: 25 on a phone, 50 elsewhere, until the user picks another size. */
  protected readonly pageSize = linkedSignal<number>(() => this.isPhone() ? 25 : 50);
  /** Display units chosen in the details, by path. */
  private readonly unitChoices = signal<ReadonlyMap<string, string>>(new Map());
  /** Unit conversions by path, kept while the path's units do not change. */
  private readonly conversionCache = new Map<string, { units: string; list: IConversionPathList | null }>();
  private sheetRef: MatBottomSheetRef<PathDetailsSheetComponent> | null = null;

  /** Also a phone on its side (`Handset`, not KIP's usual `XSmall`): too low for the details beside the list. */
  protected readonly isPhone = toSignal(inject(BreakpointObserver).observe(Breakpoints.Handset).pipe(map(state => state.matches)), { initialValue: false });

  private readonly query = computed(() => ({ text: this.search(), type: this.type(), filters: this.filters(), context: this.context() }));
  protected readonly shown = computed(() => filterPaths(this.entries(), this.query()));
  /** Chip counts: within the search, type and vessels only, so choosing a chip does not recount. */
  private readonly scope = computed(() => ({ text: this.search(), type: this.type(), context: this.context() }));
  protected readonly counts = computed(() => filterCounts(this.entries(), this.scope()));
  protected readonly total = computed(() => this.entries().length);
  protected readonly items = computed(() => toListItems(this.shown(), this.expanded(), this.descending()));
  private readonly groupKeys = computed(() => this.items().filter(item => item.kind === 'group').map(item => item.key));
  /** Pages count groups. */
  protected readonly groupCount = computed(() => this.groupKeys().length);
  protected readonly allExpanded = computed(() => {
    const keys = this.groupKeys();
    const open = this.expanded();
    return keys.length > 0 && keys.every(key => open.has(key));
  });
  /** The page shown: the one chosen, kept within the pages there are when groups go or the page size changes. */
  protected readonly currentPage = computed(() =>
    Math.min(this.pageIndex(), Math.max(0, Math.ceil(this.groupCount() / this.pageSize()) - 1)));
  protected readonly pageItems = computed(() => pageOf(this.items(), this.currentPage(), this.pageSize()));
  /** The width there is for the table, which the details take from; 0 until it is measured. */
  protected readonly tableWidth = signal(0);
  protected readonly layout = computed(() => tableLayout(this.tableWidth(), this.isPhone()));
  protected readonly shownColumns = computed(() => this.layout().columns);
  /** The classes that hide the others: `no-type no-copy`. */
  protected readonly hiddenColumns = computed(() => INSPECTOR_COLUMNS.filter(column => !this.shownColumns().includes(column)).map(column => `no-${column}`).join(' '));
  /**
   * The columns the table is built with. Those that give way to the names are hidden, not taken out: Material's table
   * would make every row again, and the button that opened the details would be gone when the focus returns to it.
   */
  protected readonly columns = computed(() => this.isPhone() ? tableLayout(0, true).columns : INSPECTOR_COLUMNS);
  protected readonly isGroup = (_index: number, item: InspectorListItem) => item.kind === 'group';
  protected readonly selected = computed(() => {
    const path = this.selectedPath();
    return path ? this.entries().find(entry => entry.path === path) ?? null : null;
  });
  protected readonly selectedUnit = computed(() => {
    const entry = this.selected();
    return entry ? this.unitFor(entry) : null;
  });
  protected readonly selectedConversions = computed(() => {
    const entry = this.selected();
    return entry ? this.conversionsFor(entry) : null;
  });
  protected readonly drawerOpen = computed(() => !!this.selected() && !this.isPhone());

  constructor() {
    this.searchInput.pipe(debounceTime(250), takeUntilDestroyed()).subscribe(text => this.search.set(text));
    this.dataService.startSkDataFullTree().pipe(
      // Diagnostic screen: the whole tree is rebuilt at most twice a second, the last state always shown.
      throttleTime(500, asyncScheduler, { leading: true, trailing: true }),
      map(paths => {
        const now = Date.now();
        return paths.filter(path => Object.keys(path.sources ?? {}).length > 0).map(path => toInspectorPath(path, now));
      }),
      takeUntilDestroyed()
    ).subscribe(entries => this.entries.set(entries));
    // The details of the path chosen: in a bottom sheet on a phone, in the drawer elsewhere. The sheet
    // closes when the screen grows (the drawer takes over) or when the path leaves the tree.
    effect(() => {
      const phone = this.isPhone();
      const entry = this.selected();
      untracked(() => {
        if (this.sheetRef && (!phone || !entry)) {
          const ref = this.sheetRef;
          this.sheetRef = null;
          ref.dismiss();
        } else if (phone && entry) {
          this.openSheet();
        }
      });
    });
    inject(DestroyRef).onDestroy(() => {
      this.sheetRef?.dismiss();
      this.dataService.stopSkDataFullTree();
    });
  }

  protected onSearch(event: Event): void {
    this.searchInput.next((event.target as HTMLInputElement).value);
  }

  protected onPage(event: PageEvent): void {
    this.pageIndex.set(event.pageIndex);
    this.pageSize.set(event.pageSize);
    // A new page starts at its top.
    this.tableScroll()?.nativeElement.scrollTo({ top: 0 });
  }

  protected copyPath(path: string, event: Event): void {
    event.stopPropagation();
    copyPathToClipboard(path, this.clipboard, this.toast);
  }

  /** The Type column: a number's SI unit, else KIP's type. */
  protected typeText(entry: InspectorPath): string {
    return entry.type === 'number' ? entry.meta?.units || 'number' : entry.type || '—';
  }

  protected setFilters(values: InspectorFilter[] | null): void {
    this.filters.set(new Set(values ?? []));
  }

  protected toggleGroup(key: string): void {
    this.expanded.update(current => {
      const next = new Set(current);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  }

  /** Opens every group shown, or folds them all when they are all open. */
  protected toggleAll(): void {
    const fold = this.allExpanded();
    // Only the groups shown: those the search or the filters hide keep their state.
    this.expanded.update(current => {
      const next = new Set(current);
      for (const key of this.groupKeys()) {
        if (fold) next.delete(key); else next.add(key);
      }
      return next;
    });
  }

  /** Opens a path's details; the row of the open one closes them again. */
  protected select(entry: InspectorPath): void {
    if (this.drawerOpen() && this.selectedPath() === entry.path) {
      this.closeDetails();
      return;
    }
    this.selectedPath.set(entry.path);
  }

  protected closeDetails(): void {
    this.selectedPath.set(null);
  }

  /** Escape closes the open details first, wherever the focus is in the page, and the page only after. */
  protected onEscape(event: Event): void {
    if (!this.drawerOpen()) return;
    event.preventDefault();
    this.closeDetails();
  }

  /** The drawer closed by itself (Escape, with the focus in the details): no path chosen any more. */
  protected onDrawerClosed(): void {
    if (this.drawerOpen()) this.closeDetails();
  }

  protected setUnit(unit: string): void {
    const path = this.selectedPath();
    if (path) this.unitChoices.update(current => new Map(current).set(path, unit));
  }

  protected valueParts(entry: InspectorPath): { text: string; symbol: string } {
    return inspectorValueParts(entry.value, entry.type, this.unitFor(entry), this.units, entry.meta?.units);
  }

  protected trackItem(_index: number, item: InspectorListItem): string {
    return `${item.kind}:${item.key}`;
  }

  /** The display unit of a number path: the one chosen in the details, else KIP's default for its units. */
  private unitFor(entry: InspectorPath): string | null {
    const conversions = this.conversionsFor(entry);
    if (!conversions) return null;
    return this.unitChoices().get(entry.path) ?? conversions.base;
  }

  /**
   * The units a number path can be shown in; null when it has no units, when KIP does not know its
   * units, or when its units are degrees (a position): KIP's angle conversions start from radians.
   */
  private conversionsFor(entry: InspectorPath): IConversionPathList | null {
    const units = entry.meta?.units;
    if (entry.type !== 'number' || !units || units === 'deg') return null;
    const cached = this.conversionCache.get(entry.path);
    if (cached?.units === units) return cached.list;
    const found = this.units.getConversionsForPath(entry.path);
    // Units KIP does not know come back as 'unitless' with every unit group: nothing to convert to.
    const list = found.base === 'unitless' ? null : found;
    this.conversionCache.set(entry.path, { units, list });
    return list;
  }

  private openSheet(): void {
    if (this.sheetRef) return;
    const data: PathDetailsSheetData = {
      entry: this.selected,
      unit: this.selectedUnit,
      conversions: this.selectedConversions,
      setUnit: unit => this.setUnit(unit),
      close: () => this.sheetRef?.dismiss(),
    };
    // KIP's bottom sheet, as the widget and dashboard menus open it; focus on the sheet, not its first field. Opened
    // from this page's view: its content injects the services this page sees.
    this.sheetRef = this.bottomSheet.open(PathDetailsSheetComponent, { data, ariaLabel: 'Path details', autoFocus: 'dialog', viewContainerRef: this.viewContainerRef });
    const ref = this.sheetRef;
    // Closed by the user: no path chosen any more. Closed by the code (see the constructor): sheetRef is
    // already cleared, and the choice stays.
    ref.afterDismissed().subscribe(() => {
      if (this.sheetRef !== ref) return;
      this.sheetRef = null;
      this.selectedPath.set(null);
    });
  }
}
