import { Routes } from '@angular/router';
import { DashboardComponent } from './kip-ui/dashboard/dashboard/dashboard.component';
import { splitShellGuard } from './core/guards/split-shell.guard';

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
    title: 'KIP - Settings'
  },
  {
    path: 'options',
    loadComponent: () => import('./kip-ui/pages/options/tabs/tabs.component').then(m => m.TabsComponent),
    title: 'KIP - Options'
  },
  {
    path: 'remote',
    loadComponent: () => import('./kip-ui/pages/remote-control/remote-control.component').then(m => m.RemoteControlComponent),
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
    title: 'KIP - Help'
  },
  {
    path: 'data',
    loadComponent: () => import('./kip-ui/pages/data-inspector/data-inspector.component').then(m => m.DataInspectorComponent),
    title: 'KIP - Data Inspector'
  },
  {
    path: 'login',
    loadComponent: () => import('./kip-ui/pages/login/login-page.component').then(m => m.LoginPageComponent),
    title: 'KIP - Sign in'
  },
  {
    path: '**',
    component: DashboardComponent,
    canMatch: [splitShellGuard]
  }
];
