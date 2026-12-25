import { Component, computed, inject, input, signal, OnInit } from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';
import { MatIconRegistry } from '@angular/material/icon';
import { MatTabsModule } from '@angular/material/tabs';
import { WidgetWithPluginStatus, WidgetService } from '../../../core/widget/widget.service';
import type { WidgetDefinition } from '../../../core/widget/widget-definition';
import { WidgetListCardComponent } from '../widget-list-card/widget-list-card.component';

@Component({
  selector: 'widgets-list',
  imports: [MatTabsModule, WidgetListCardComponent],
  templateUrl: './widgets-list.component.html',
  styleUrl: './widgets-list.component.scss'
})
export class WidgetsListComponent implements OnInit {
  /** Handles the chosen widget. The list stays open: whoever opened it moves on or closes it. */
  public readonly choose = input.required<(widget: WidgetDefinition) => Promise<void>>();
  private readonly iconRegistry = inject(MatIconRegistry);
  private readonly sanitizer = inject(DomSanitizer);
  private _chosen = false;
  private readonly _widgets = inject(WidgetService);
  private readonly widgets = signal<WidgetWithPluginStatus[]>([]);
  protected readonly categories = ['All', ...this._widgets.categories];
  protected readonly selectedCategory = signal('All');
  protected readonly shownWidgets = computed(() => {
    const category = this.selectedCategory();
    return category === 'All' ? this.widgets() : this.widgets().filter(widget => widget.category === category);
  });

  ngOnInit(): void {
    void this.loadWidgets();
  }

  private async loadWidgets(): Promise<void> {
    const widgets = await this._widgets.getKipWidgetsWithStatus();
    // The icons are in the definitions, part of KIP's own code: safe to show as they are.
    for (const { selector, icon } of widgets) {
      this.iconRegistry.addSvgIconLiteral(selector, this.sanitizer.bypassSecurityTrustHtml(icon));
    }
    this.widgets.set(widgets);
  }

  protected async onSelectWidget(selectedWidget: WidgetWithPluginStatus): Promise<void> {
    // A disabled card can be activated with the keyboard; a second choice can come while the first is handled.
    if (!selectedWidget.isDependencyValid || this._chosen) return;
    this._chosen = true;
    try {
      await this.choose()(selectedWidget);
    } finally {
      this._chosen = false;
    }
  }
}
