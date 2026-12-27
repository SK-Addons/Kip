import { inject } from '@angular/core';
import { type CanMatchFn, RedirectCommand, Router } from '@angular/router';

/** A tab of the Options page: its key, the last part of its address (`#/options/units`), and its label. */
export interface IOptionsTab {
  key: string;
  label: string;
}

/** The tabs of the Options page, in their order. The first one opens when the address names none. */
export const OPTIONS_TABS: readonly IOptionsTab[] = [
  { key: 'display', label: 'Display' },
  { key: 'units', label: 'Units' },
  { key: 'notifications', label: 'Notifications & Audio' },
  { key: 'connection', label: 'Connectivity' },
  { key: 'configurations', label: 'Configurations' }
];

/**
 * Lets the Options page open on the tab its address names. An address with another key goes to the first tab, in
 * place of the wrong address in the browser's history.
 *
 * @example { path: 'options/:tab', canMatch: [optionsTabGuard], loadComponent: … }
 */
export const optionsTabGuard: CanMatchFn = (_route, segments) => {
  const key = segments[1]?.path;
  if (OPTIONS_TABS.some(tab => tab.key === key)) return true;
  const firstTab = inject(Router).createUrlTree(['/options', OPTIONS_TABS[0].key]);
  return new RedirectCommand(firstTab, { replaceUrl: true });
};
