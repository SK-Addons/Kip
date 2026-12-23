import { Component, inject, signal, OnInit } from '@angular/core';
import { MatButtonToggleChange, MatButtonToggleModule } from '@angular/material/button-toggle';
import { WidgetDescriptionWithPluginStatus, WidgetService, WidgetDescription } from '../../../core/dashboard/widget.service';
import { WidgetListCardComponent } from '../widget-list-card/widget-list-card.component';
import { MAT_DIALOG_DATA } from '@angular/material/dialog';
import type { DialogComponentData } from '../../../core/interfaces/dialog-data';

/** What the widget list gets in its dialog's `payload`: where it hands over the chosen widget. */
export interface IWidgetListPayload {
  /** Gets the chosen widget. The list stays open: whoever opened it closes it. */
  choose: (widget: WidgetDescription) => void;
}

@Component({
  selector: 'widgets-list',
  imports: [MatButtonToggleModule, WidgetListCardComponent],
  templateUrl: './widgets-list.component.html',
  styleUrl: './widgets-list.component.scss'
})
export class WidgetsListComponent implements OnInit {
  private readonly _payload: IWidgetListPayload = inject<DialogComponentData>(MAT_DIALOG_DATA).payload;
  private _chosen = false;
  protected _widgets = inject(WidgetService);
  private _widgetsList: WidgetDescriptionWithPluginStatus[] = [];
  protected filteredWidgetsList = signal<WidgetDescriptionWithPluginStatus[]>([]);
  protected _widgetCategory = signal<string>("Core");
  protected isDependencyValid = signal<boolean>(true);

  ngOnInit(): void {
    this.loadWidgets();
  }

  private async loadWidgets(): Promise<void> {
    this._widgetsList = await this._widgets.getKipWidgetsWithStatus();
    this.filteredWidgetsList.set(this._widgetsList.filter(widget => widget.category === this._widgetCategory()));
  }

  protected onCategoryChange(category: MatButtonToggleChange): void {
    this.filteredWidgetsList.set(this._widgetsList.filter(widget => widget.category === category.value));
    this._widgetCategory.set(category.value);
  }

  protected onSelectWidget(selectedWidget: WidgetDescriptionWithPluginStatus): void {
    // A disabled card can be activated with the keyboard; a second choice can come before the list closes.
    if (!selectedWidget.isDependencyValid || this._chosen) return;
    this._chosen = true;
    const {
      name,
      description,
      icon,
      minWidth,
      minHeight,
      defaultWidth,
      defaultHeight,
      category,
      requiredPlugins,
      anyOfPlugins,
      selector,
      componentClassName
    } = selectedWidget;

    const widget: WidgetDescription = {
      name,
      description,
      icon,
      minWidth,
      minHeight,
      defaultWidth,
      defaultHeight,
      category,
      requiredPlugins,
      // Only include anyOfPlugins if present
      ...(anyOfPlugins ? { anyOfPlugins } : {}),
      selector,
      componentClassName
    };
    this._payload.choose(widget);
  }
}
