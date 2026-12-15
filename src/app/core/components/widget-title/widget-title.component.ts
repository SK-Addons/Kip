import { AfterViewInit, Component, ElementRef, inject, input, OnChanges, viewChild, OnDestroy } from '@angular/core';
import { CanvasService } from '../../services/canvas.service';

@Component({
  selector: 'widget-title',
  imports: [],
  templateUrl: './widget-title.component.html',
  styleUrl: './widget-title.component.scss'
})
export class WidgetTitleComponent implements AfterViewInit, OnChanges, OnDestroy {
  protected text = input.required<string>();
  protected color = input.required<string>();
  /** Text height, as a fraction of this element's height. */
  protected readonly textFraction = input(0.1);
  /** Centers the text across this element, instead of starting it at the left. */
  protected readonly centerX = input(false);
  /** Centers the text down this element, instead of keeping it at the top. */
  protected readonly centerY = input(false);
  protected canvasRef = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  private canvas = inject(CanvasService);
  private canvasElement: HTMLCanvasElement | null = null;
  private canvasCtx: CanvasRenderingContext2D | null = null;
  private isReady = false;
  private cssWidth = 0;
  private cssHeight = 0;

  constructor() {
  }

  ngAfterViewInit(): void {
    this.canvasElement = this.canvasRef().nativeElement;
    this.canvasCtx = this.canvasElement.getContext('2d');
    if (!this.canvasCtx) {
      return;
    }
    this.canvas.registerCanvas(this.canvasElement, {
      autoRelease: true,
      onResize: (w, h) => {
        this.cssWidth = w;
        this.cssHeight = h;
        this.drawTitle();
      }
    });
    this.cssHeight = Math.round(this.canvasElement.getBoundingClientRect().height);
    this.cssWidth = Math.round(this.canvasElement.getBoundingClientRect().width);
    this.isReady = true;
    this.drawTitle();
  }

  ngOnChanges() {
    this.drawTitle();
  }

  protected drawTitle() {
    if (!this.isReady || !this.canvasCtx) return;
    this.canvas.drawTitle(this.canvasCtx, this.text(), this.color(), 'normal', this.cssWidth, this.cssHeight, this.textFraction(), { x: this.centerX(), y: this.centerY() });
  }

  ngOnDestroy(): void {
    try {
      if (this.canvasElement) {
        this.canvas.unregisterCanvas(this.canvasElement);
      }
    }
    catch { /* ignore */ }
    this.canvasCtx = null;
    this.canvasElement = null;
  }
}
