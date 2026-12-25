import { Component, inject, input, signal, OnInit } from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';
import { MatIconRegistry } from '@angular/material/icon';
import { MatButtonToggleChange, MatButtonToggleModule } from '@angular/material/button-toggle';
import { WidgetWithPluginStatus, WidgetService } from '../../../core/widget/widget.service';
import type { WidgetDefinition } from '../../../core/widget/widget-definition';
import { WidgetListCardComponent } from '../widget-list-card/widget-list-card.component';

@Component({
  selector: 'widgets-list',
  imports: [MatButtonToggleModule, WidgetListCardComponent],
  templateUrl: './widgets-list.component.html',
  styleUrl: './widgets-list.component.scss'
})
export class WidgetsListComponent implements OnInit {
  /** Handles the chosen widget. The list stays open: whoever opened it moves on or closes it. */
  public readonly choose = input.required<(widget: WidgetDefinition) => Promise<void>>();
  private readonly iconRegistry = inject(MatIconRegistry);
  private readonly sanitizer = inject(DomSanitizer);
  private _chosen = false;
  protected _widgets = inject(WidgetService);
  private _widgetsList: WidgetWithPluginStatus[] = [];
  protected filteredWidgetsList = signal<WidgetWithPluginStatus[]>([]);
  protected _widgetCategory = signal<string>("Core");
  protected isDependencyValid = signal<boolean>(true);

  ngOnInit(): void {
    this.loadWidgets();
  }

  private async loadWidgets(): Promise<void> {
    this._widgetsList = await this._widgets.getKipWidgetsWithStatus();
    // The icons are in the definitions, part of KIP's own code: safe to show as they are.
    for (const { selector, icon } of this._widgetsList) {
      this.iconRegistry.addSvgIconLiteral(selector, this.sanitizer.bypassSecurityTrustHtml(icon));
    }
    this.filteredWidgetsList.set(this._widgetsList.filter(widget => widget.category === this._widgetCategory()));
  }

  protected onCategoryChange(category: MatButtonToggleChange): void {
    this.filteredWidgetsList.set(this._widgetsList.filter(widget => widget.category === category.value));
    this._widgetCategory.set(category.value);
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
