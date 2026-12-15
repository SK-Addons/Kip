import { Component, ComponentRef, Input, Directive } from '@angular/core';

export type NgCompInputs = Record<string, unknown>;

export interface NgGridStackNode {
  id?: string;
  [key: string]: unknown;
}

export interface NgGridStackWidget extends NgGridStackNode {
  props?: NgCompInputs;
  component?: string;
  w?: number;
  h?: number;
  x?: number;
  y?: number;
}

export interface NgGridStackOptions {
  [key: string]: unknown;
  children?: NgGridStackWidget[];
}

@Directive()
export class BaseWidget {
  public _compRef?: ComponentRef<BaseWidget>;

  public serialize(): NgCompInputs {
    return {};
  }

  public deserialize(widget: NgGridStackWidget): void {
    Object.entries(widget.props ?? {}).forEach(([name, value]) => this._compRef?.setInput(name, value));
  }
}

@Component({
  selector: 'gridstack',
  template: ''
})
export class GridstackComponent {
  @Input() public options?: NgGridStackOptions;

  public grid = {
    setStatic: (flag: boolean) => {
      void flag;
      return undefined;
    },
    getGridItems: () => [] as (HTMLElement & { gridstackNode?: Record<string, unknown> })[],
    getCellFromPixel: (point: { left: number; top: number }) => {
      void point;
      return { x: 0, y: 0 };
    },
    isAreaEmpty: (x: number, y: number, w: number, h: number) => {
      void x;
      void y;
      void w;
      void h;
      return true;
    },
    addWidget: (widget: unknown) => ({ gridstackNode: widget as Record<string, unknown> }),
    removeWidget: (el: unknown) => {
      void el;
      return undefined;
    },
    save: (saveContent?: boolean, saveGridOpt?: boolean) => {
      void saveContent;
      void saveGridOpt;
      return [] as NgGridStackWidget[];
    },
    load: (widgets: unknown) => {
      void widgets;
      return undefined;
    },
    batchUpdate: (flag?: boolean) => {
      void flag;
      return undefined;
    },
  };

  public static registerComponents(components: unknown[]): void {
    void components;
    // no-op for tests
  }
}
