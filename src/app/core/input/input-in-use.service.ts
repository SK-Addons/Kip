import { InputModalityDetector } from '@angular/cdk/a11y';
import { inject, Service } from '@angular/core';
import { isTouchDevice } from '../platform/platform.util';

/**
 * What the user acts with now: a finger, a mouse or a keyboard, from the last thing they did. A tablet with a keyboard is
 * both, in turn. It decides where the focus goes when a page, a dialog or a panel opens: never to a field after a touch,
 * which would show the keyboard of the screen (`docs/architecture.md`, Keyboard focus).
 *
 * @example if (!inject(InputInUseService).isTouch()) field.focus();
 */
@Service()
export class InputInUseService {
  private readonly detector = inject(InputModalityDetector);

  /** A finger. Before the user does anything, whether the device is one to touch. */
  public isTouch(): boolean {
    const last = this.detector.mostRecentModality;
    return last ? last === 'touch' : isTouchDevice();
  }

  /** A keyboard. */
  public isKeyboard(): boolean {
    return this.detector.mostRecentModality === 'keyboard';
  }
}
