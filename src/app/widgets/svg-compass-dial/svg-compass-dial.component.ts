import { Component, ElementRef, OnDestroy, afterRenderEffect, computed, input, untracked, viewChild } from '@angular/core';
import { DIAL_CX, DIAL_CY, R_BEZEL, R_FACE, R_TICK, polar, range, taper, ticks } from '../shared/dial-geometry';
import { interpolateAngle, normalizeAngle, stopTween, tweenValue } from '../../core/utils/widget-tween.util';
import { fitSvgText } from '../../core/utils/widget-text.util';

/** 'card' rotates the card under a fixed needle at the top, pointing down; 'needle' keeps the card fixed and swings the needle. */
export type CompassDialMode = 'card' | 'needle';

interface ICompassLabel { bearing: number; x: number; y: number; text: string; kind: 'north' | 'point' | 'numeral'; }

// Inside the major ticks with room to spare, so labels never touch them.
const R_LABEL = 90;
const R_NEEDLE_BASE = 58;
const NEEDLE_HALF_WIDTH = 7;
const NEEDLE_LENGTH = R_TICK - R_NEEDLE_BASE;
/** Room for the title between the card labels, and its font sizes (user units). */
const LABEL_MAX_WIDTH = 130;
const LABEL_MAX_SIZE = 18;
const LABEL_MIN_SIZE = 12;
const POINTS_8 = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
const CARDINALS: Record<number, string> = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' };
const TWEEN = 'heading';

/**
 * Presentational SVG compass: bezel and face, a 360° card with ticks and
 * labels, and a needle: fixed at the top and pointing down over a rotating
 * card, or turning over a fixed card. Card labels stay upright as the card turns.
 *
 * The card rotation, label rotations and needle are animated with
 * svg-tween (d3-transition) and are not bound in the template.
 */
@Component({
  selector: 'svg-compass-dial',
  templateUrl: './svg-compass-dial.component.svg',
  styleUrl: './svg-compass-dial.component.scss',
})
export class SvgCompassDialComponent implements OnDestroy {
  public readonly label = input<string>('');
  /** Heading / angle in degrees, 0-360. */
  public readonly value = input<number>(0);
  public readonly valueText = input<string>('--');
  /** Unit symbol shown after the value. */
  public readonly unit = input<string>('°');
  public readonly mode = input<CompassDialMode>('card');
  /** Label every 30° with degrees instead of every 45° with compass points. */
  public readonly useNumbers = input<boolean>(false);
  public readonly showValue = input<boolean>(true);
  /** Needle colour. */
  public readonly color = input<string>('var(--kip-contrast-color)');
  /** Card ring and compass point letters (dim shade of the widget colour, like KIP's canvas compass). */
  public readonly scaleColor = input<string>('var(--kip-contrast-dim-color)');
  public readonly valueColor = input<string>('var(--kip-contrast-color)');
  public readonly animationMs = input<number>(0);

  protected readonly cx = DIAL_CX;
  protected readonly cy = DIAL_CY;
  protected readonly rBezel = R_BEZEL;
  protected readonly rFace = R_FACE;

  private readonly svg = viewChild.required<ElementRef<SVGSVGElement>>('svg');
  private readonly card = viewChild.required<ElementRef<SVGGElement>>('card');
  private readonly labelGroup = viewChild.required<ElementRef<SVGGElement>>('labelGroup');
  private readonly needleShape = viewChild.required<ElementRef<SVGPolygonElement>>('needle');
  private readonly labelEl = viewChild.required<ElementRef<SVGTextElement>>('labelEl');
  private readonly valueEl = viewChild<ElementRef<SVGTextElement>>('valueEl');
  private readonly unitEl = viewChild<ElementRef<SVGTextElement>>('unitEl');

  /** Angle currently drawn. */
  private shown: number | null = null;

  private readonly labelStep = computed(() => this.useNumbers() ? 30 : 45);

  /** Like KIP's canvas compass: a tick every 10° between numerals, one tick between compass points. */
  protected readonly midTickPath = computed(() => {
    const step = this.useNumbers() ? 10 : 22.5;
    return ticks(R_TICK, 10, range(0, 360, step).filter(b => b % this.labelStep() !== 0));
  });
  protected readonly majorTickPath = computed(() => ticks(R_TICK, 15, range(this.labelStep(), 360, this.labelStep())));
  protected readonly northTickPath = ticks(R_TICK, 18, [0]);

  protected readonly labels = computed<ICompassLabel[]>(() => range(0, 360, this.labelStep()).map(bearing => {
    const cardinal = CARDINALS[bearing];
    const text = this.useNumbers() ? (cardinal ?? `${bearing}`) : POINTS_8[bearing / 45];
    // Letters take the scale colour; degree numerals stay neutral.
    const kind = bearing === 0 ? 'north' : cardinal || !this.useNumbers() ? 'point' : 'numeral';
    const [x, y] = polar(R_LABEL, bearing);
    return { bearing, x, y, text, kind };
  }));

  /** 8-point compass direction of the current value, e.g. 'SW'. */
  protected readonly direction = computed(() => POINTS_8[Math.round(normalizeAngle(this.value()) / 45) % 8]);

  protected readonly ariaLabel = computed(() => `${this.label()} ${this.valueText()}${this.unit()} ${this.direction()}`.trim());

  constructor() {
    afterRenderEffect(() => fitSvgText(this.labelEl().nativeElement, this.label(), LABEL_MAX_WIDTH, LABEL_MAX_SIZE, LABEL_MIN_SIZE));
    this.placeValue();
    this.animate();
  }

  /** The digits stay centred on the dial; the unit follows them on the right. */
  private placeValue(): void {
    afterRenderEffect(() => {
      this.valueText();
      this.unit();
      const value = this.valueEl()?.nativeElement;
      const unit = this.unitEl()?.nativeElement;
      if (!value || !unit) return;
      const width = typeof value.getComputedTextLength === 'function' ? value.getComputedTextLength() : 0;
      unit.setAttribute('x', (DIAL_CX + width / 2).toFixed(2));
    });
  }

  private animate(): void {
    afterRenderEffect(() => {
      const target = normalizeAngle(this.value());
      const duration = this.animationMs();
      // Labels and mode change what is drawn: place everything again.
      this.labels();
      this.mode();
      untracked(() => {
        const from = this.shown;
        const animate = from != null && from !== target;
        tweenValue(this.svg().nativeElement, TWEEN, animate ? interpolateAngle(from, target) : () => target,
          animate ? duration : 0, v => this.render(v));
      });
    });
  }

  ngOnDestroy(): void {
    stopTween(this.svg().nativeElement, TWEEN);
  }

  private render(angle: number): void {
    this.shown = angle;
    const rotation = this.mode() === 'card' ? -angle : 0;
    this.card().nativeElement.setAttribute('transform', `rotate(${rotation.toFixed(2)} ${DIAL_CX} ${DIAL_CY})`);
    // Labels turn with the card; turning each back around its own centre keeps it upright.
    const texts = this.labelGroup().nativeElement.children;
    this.labels().forEach((l, i) => {
      texts[i]?.setAttribute('transform', `rotate(${(-rotation).toFixed(2)} ${l.x.toFixed(2)} ${l.y.toFixed(2)})`);
    });
    // Same needle in both modes. Over a fixed card it reaches the outer end of the ticks; over a turning
    // card it sits at the top, base on the bezel, pointing down at the heading.
    this.needleShape().nativeElement.setAttribute('points', this.mode() === 'needle'
      ? taper(R_NEEDLE_BASE, NEEDLE_HALF_WIDTH, R_TICK, angle)
      : taper(R_BEZEL - 2, NEEDLE_HALF_WIDTH, R_BEZEL - 2 - NEEDLE_LENGTH, 0));
  }
}
