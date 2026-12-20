import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it } from 'vitest';
import { PageContentDirective } from './page-content.directive';

@Component({
  imports: [PageContentDirective],
  template: `
    <header><button id="close">Close</button></header>
    @if (shown()) {
      <div id="content" kipPageContent="Data Inspector">
        <input id="search">
      </div>
    }
  `
})
class TestPageComponent {
  readonly shown = signal(true);
}

describe('PageContentDirective', () => {
  const show = async (shown = true) => {
    const fixture = TestBed.createComponent(TestPageComponent);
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

  it('leaves the focus where the user put it in the page', async () => {
    const fixture = await show(false);
    fixture.componentInstance.shown.set(true);
    fixture.detectChanges();
    byId('search').focus();
    await fixture.whenStable();

    expect(document.activeElement).toBe(byId('search'));
  });
});
