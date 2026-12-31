import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { InputInUseService } from '../../../core/input/input-in-use.service';
import { PageContentDirective } from './page-content.directive';

@Component({
  imports: [PageContentDirective],
  template: `
    <header><button id="close">Close</button></header>
    @if (shown()) {
      <div id="content" kipPageContent="Data Inspector">
        <input id="search" [attr.cdkFocusInitial]="main() ? '' : null">
      </div>
    }
  `
})
class TestPageComponent {
  readonly shown = signal(true);
  readonly main = signal(false);
}

describe('PageContentDirective', () => {
  const show = async (shown = true, main = false) => {
    const fixture = TestBed.createComponent(TestPageComponent);
    fixture.componentInstance.main.set(main);
    fixture.componentInstance.shown.set(shown);
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
    await fixture.whenStable();
    return fixture;
  };
  const byId = (id: string) => document.getElementById(id) as HTMLElement;

  afterEach(() => document.body.replaceChildren());

  it('makes the content the main landmark of the page, named by its title', async () => {
    await show();

    expect(byId('content').getAttribute('role')).toBe('main');
    expect(byId('content').getAttribute('aria-label')).toBe('Data Inspector');
  });

  it('takes the focus when the page opens: the next Tab goes to the content, not to the header', async () => {
    await show();

    expect(document.activeElement).toBe(byId('content'));
    expect(byId('content').tabIndex).toBe(-1);
  });

  it.each([['its main field, when it has one', false, 'search'], ['no field after a touch', true, 'content']])('gives the focus to %s', async (_what, touch, focused) => {
    vi.spyOn(TestBed.inject(InputInUseService), 'isTouch').mockReturnValue(touch);
    await show(true, true);

    expect(document.activeElement).toBe(byId(focused));
  });

  it('leaves the focus where the user put it in the page', async () => {
    const fixture = await show(false);
    fixture.componentInstance.shown.set(true);
    fixture.detectChanges();
    byId('search').focus();
    await fixture.whenStable();

    expect(document.activeElement).toBe(byId('search'));
  });
});
