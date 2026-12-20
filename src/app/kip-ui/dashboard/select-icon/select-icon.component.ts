import { Component, ElementRef, computed, input, output, signal, effect, untracked, viewChildren } from '@angular/core';

import { MatIconModule } from '@angular/material/icon';

interface IconData {
  id: string;
}

@Component({
  selector: 'select-icon',
  imports: [MatIconModule],
  templateUrl: './select-icon.component.html',
  styleUrl: './select-icon.component.scss'
})
export class SelectIconComponent {
  iconFile = input<string>('assets/svg/icons.svg');
  currentIcon = input<string | undefined>(undefined);
  selectedIcon = output<string>();

  icons = signal<IconData[]>([]);
  selected = signal<string>('');
  /** The one icon that Tab reaches, as in a group of radio buttons: the selected one, else the first. */
  protected readonly focusIndex = computed(() => Math.max(0, this.icons().findIndex(icon => icon.id === this.selected())));
  private readonly items = viewChildren<ElementRef<HTMLElement>>('item');

  constructor() {
    this.loadIcons();
    // Watch for changes to currentIcon and update selection
    effect(() => {
      const current = this.currentIcon();
      untracked(() => {
        if (current && this.selected() !== current) {
          this.selected.set(current);
        }
      });
    });
  }

  private async loadIcons() {
    try {
      // Load the SVG file to extract icon IDs
      const response = await fetch(this.iconFile());
      const svgText = await response.text();
      const parser = new DOMParser();
      const svgDoc = parser.parseFromString(svgText, 'image/svg+xml');
      const defs = svgDoc.querySelector('defs');
      if (!defs) return;

      const iconElements = defs.querySelectorAll('svg');
      const icons: IconData[] = [];
      iconElements.forEach(el => {
        const id = el.getAttribute('id');
        if (id && id.startsWith('dashboard-')) {
          icons.push({ id });
        }
      });
      this.icons.set(icons);

      // Set initial selection after icons are loaded
      const current = this.currentIcon();
      if (current) {
        this.selected.set(current);
      }
    } catch (error) {
      console.error('Error loading icons:', error);
    }
  }

  selectIcon(iconId: string) {
    this.selected.set(iconId);
    this.selectedIcon.emit(iconId);
  }

  /** `dashboard-sail-boat` is read "sail boat". */
  protected iconLabel(iconId: string): string {
    return iconId.replace(/^dashboard-/, '').replaceAll('-', ' ');
  }

  /** The arrow keys, Home and End select another icon and move the focus to it, as in a group of radio buttons. */
  protected onKeydown(event: KeyboardEvent): void {
    if (event.altKey || event.ctrlKey || event.metaKey) return; // the browser's and KIP's shortcuts
    const count = this.icons().length;
    // With none checked, the first arrow checks the icon that has the focus.
    const isChecked = this.icons().some(icon => icon.id === this.selected());
    const current = isChecked ? this.focusIndex() : this.focusIndex() - (['ArrowRight', 'ArrowDown'].includes(event.key) ? 1 : -1);
    const next = {
      ArrowRight: current + 1,
      ArrowDown: current + 1,
      ArrowLeft: current - 1,
      ArrowUp: current - 1,
      Home: 0,
      End: count - 1
    }[event.key];
    if (next === undefined || count === 0) return;

    event.preventDefault(); // the arrows would scroll the dialog
    const index = (next + count) % count;
    this.selectIcon(this.icons()[index].id);
    this.items()[index]?.nativeElement.focus();
  }
}
