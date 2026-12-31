import { Routes } from '@angular/router';
import { DashboardComponent } from './kip-ui/dashboard/dashboard/dashboard.component';
import { splitShellGuard } from './core/dashboard/split-shell.guard';
import { OPTIONS_TABS, optionsTabGuard } from './kip-ui/pages/options/options-page/options-tabs';
import { PRELOADED } from './core/ui/idle-page-preloading';

export const routes: Routes = [
  {
    path: 'dashboard/:id',
    component: DashboardComponent,
    canMatch: [splitShellGuard]
  },
  {
    path: 'chartplotter/:id',
    loadComponent: () => import('./kip-ui/dashboard/split-shell/split-shell.component').then(m => m.SplitShellComponent),
    canMatch: [splitShellGuard]
  },
  {
    path: 'settings',
    loadComponent: () => import('./kip-ui/pages/settings/settings.component').then(m => m.SettingsComponent),
    data: PRELOADED,
    title: 'KIP - Settings'
  },
  {
    path: 'options',
    redirectTo: `options/${OPTIONS_TABS[0].key}`,
    pathMatch: 'full'
  },
  {
    path: 'options/:tab',
    loadComponent: () => import('./kip-ui/pages/options/options-page/options-page.component').then(m => m.OptionsPageComponent),
    data: PRELOADED,
    canMatch: [optionsTabGuard],
    title: 'KIP - Options'
  },
  {
    path: 'remote',
    loadComponent: () => import('./kip-ui/pages/remote-control/remote-control.component').then(m => m.RemoteControlComponent),
    data: PRELOADED,
    title: 'KIP - Remote Control'
  },
  {
    path: 'help/:page',
    loadComponent: () => import('./kip-ui/pages/app-help/app-help.component').then(m => m.AppHelpComponent),
    title: 'KIP - Help'
  },
  {
    path: 'help',
    loadComponent: () => import('./kip-ui/pages/app-help/app-help.component').then(m => m.AppHelpComponent),
    data: PRELOADED,
    title: 'KIP - Help'
  },
  {
    path: 'data',
    loadComponent: () => import('./kip-ui/pages/data-inspector/data-inspector.component').then(m => m.DataInspectorComponent),
    data: PRELOADED,
    title: 'KIP - Data Inspector'
  },
  {
    path: '**',
    component: DashboardComponent,
    canMatch: [splitShellGuard]
  }
];
