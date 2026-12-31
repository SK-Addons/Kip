import { afterNextRender, Directive, ElementRef, inject, input } from '@angular/core';
import { InputInUseService } from '../../../core/input/input-in-use.service';

/**
 * The content of a KIP page, after its header: the main landmark of the page, named by its title. It takes the focus
 * when the page opens, so the first Tab goes to the first control of the content, not to the buttons of the header
 * (Shift+Tab still reaches them). A page whose main field is marked `cdkFocusInitial` gives it the focus instead, but not
 * after a touch: a tablet would show its keyboard.
 *
 * @example
 * <page-header [pageTitle]="pageTitle" svgIconId="troubleshoot" />
 * <div [kipPageContent]="pageTitle">...</div>
 */
@Directive({
  selector: '[kipPageContent]',
  host: {
    role: 'main',
    tabindex: '-1',
    '[attr.aria-label]': 'kipPageContent()',
    // The container only holds the place of the focus: the controls show their own.
    style: 'outline: none'
  }
})
export class PageContentDirective {
  /** The title of the page. */
  readonly kipPageContent = input.required<string>();

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const input = inject(InputInUseService);
    afterNextRender(() => {
      // Only when nothing has it: the user may already be in the page, or in its header while it loaded.
      if (document.activeElement && document.activeElement !== document.body) return;
      const main = input.isTouch() ? null : host.querySelector<HTMLElement>('[cdkFocusInitial]');
      (main ?? host).focus({ preventScroll: true });
    });
  }
}
