import { Component, input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';
import type { IWidgetPluginStatus } from '../../../core/dashboard/widget.service';

@Component({
  selector: 'widget-list-card',
  imports: [CommonModule, MatIconModule],
  templateUrl: './widget-list-card.component.html',
  styleUrl: './widget-list-card.component.scss',
  host: { '(keydown)': 'onKeydown($event)' }
})
export class WidgetListCardComponent {
  protected svgIcon = input.required<string>();
  protected iconSize = input.required<number>();
  protected name = input.required<string>();
  protected description = input.required<string>();
  protected pluginsStatus = input.required<IWidgetPluginStatus[]>();
  protected pluginDependencyValid = input.required<boolean>();
  /** What an administrator must do before this widget can be chosen, shown after the plugins. */
  protected dependencyHint = input<string | null>(null);

  protected onKeydown(ev: KeyboardEvent) {
    if (ev.key === 'Enter' || ev.key === ' ') {
      ev.preventDefault();
      (ev.target as HTMLElement).click();
    }
  }
}

