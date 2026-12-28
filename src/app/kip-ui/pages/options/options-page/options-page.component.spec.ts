import { Component, input, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, RedirectCommand, Router, UrlSegment, type Route } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { MatTab, MatTabContent, MatTabGroup } from '@angular/material/tabs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { OptionsPageComponent } from './options-page.component';
import { OPTIONS_TABS, optionsTabGuard } from './options-tabs';
import { ConfigService } from '../../../../core/config/config.service';
import { READ_ONLY_ACCESS } from '../../../../core/config/config-access';
import { PageHeaderComponent } from '../../../shared/page-header/page-header.component';
import { PageContentDirective } from '../../../shared/page-content/page-content.directive';

// The tabs' own content needs the whole session: each tab here shows only its name.
@Component({ selector: 'display-tab', template: 'display tab' })
class DisplayTabStub {}
@Component({ selector: 'units-tab', template: 'units tab' })
class UnitsTabStub {}
@Component({ selector: 'notifications-tab', template: 'notifications tab' })
class NotificationsTabStub {}
@Component({ selector: 'connection-tab', template: 'connection tab' })
class ConnectionTabStub {
  public readonly active = input(true);
}
@Component({ selector: 'configurations-tab', template: 'configurations tab' })
class ConfigurationsTabStub {
  public readonly active = input(true);
}

function runGuard(...paths: string[]) {
  return TestBed.runInInjectionContext(() => optionsTabGuard({} as Route, paths.map(path => new UrlSegment(path, {})), {} as never));
}

describe('OptionsPageComponent', () => {
  let harness: RouterTestingHarness;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [provideRouter([
        { path: 'options', redirectTo: `options/${OPTIONS_TABS[0].key}`, pathMatch: 'full' },
        { path: 'options/:tab', component: OptionsPageComponent, canMatch: [optionsTabGuard] }
      ])]
    });
    TestBed.overrideComponent(OptionsPageComponent, { set: { imports: [
      PageHeaderComponent, PageContentDirective, MatTabGroup, MatTab, MatTabContent,
      DisplayTabStub, UnitsTabStub, NotificationsTabStub, ConnectionTabStub, ConfigurationsTabStub
    ] } });
    harness = await RouterTestingHarness.create();
  });

  function selectedTab(): string {
    return harness.routeNativeElement?.querySelector('[role="tab"][aria-selected="true"]')?.textContent?.trim() ?? '';
  }

  it('opens on the tab its address names, and shows only that tab content', async () => {
    await harness.navigateByUrl('/options/units', OptionsPageComponent);

    expect(selectedTab()).toBe('Units');
    expect(harness.routeNativeElement?.textContent).toContain('units tab');
    expect(harness.routeNativeElement?.textContent).not.toContain('display tab');
  });

  it('opens on the first tab when the address names none', async () => {
    await harness.navigateByUrl('/options', OptionsPageComponent);

    expect(TestBed.inject(Router).url).toBe('/options/display');
    expect(selectedTab()).toBe('Display');
  });

  it('keeps a tab once opened, so what was typed there is still there when the user comes back', async () => {
    await harness.navigateByUrl('/options/units', OptionsPageComponent);
    await harness.navigateByUrl('/options/display', OptionsPageComponent);

    expect(selectedTab()).toBe('Display');
    expect(harness.routeNativeElement?.textContent).toContain('units tab');
  });

  it('changes the address in place when another tab is chosen', async () => {
    await harness.navigateByUrl('/options/display', OptionsPageComponent);
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate');

    const tabs = harness.routeNativeElement?.querySelectorAll<HTMLElement>('[role="tab"]');
    tabs?.[3].click();
    harness.detectChanges();
    await harness.fixture.whenStable();

    expect(navigate).toHaveBeenCalledWith(['/options', 'connection'], { replaceUrl: true });
  });

  it('keeps what the address asks of a tab when the address opens it from another one', async () => {
    await harness.navigateByUrl('/options/units', OptionsPageComponent);
    await harness.navigateByUrl('/options/configurations?view=templates', OptionsPageComponent);
    await harness.fixture.whenStable();

    expect(selectedTab()).toBe('Configurations');
    expect(TestBed.inject(Router).url).toBe('/options/configurations?view=templates');
  });
});

describe('optionsTabGuard', () => {
  beforeEach(() => TestBed.configureTestingModule({ providers: [provideRouter([])] }));

  it('lets every tab of the page through', () => {
    for (const { key } of OPTIONS_TABS) {
      expect(runGuard('options', key)).toBe(true);
    }
  });

  it('sends an unknown tab to the first one, in place of the wrong address', () => {
    const result = runGuard('options', 'nowhere');

    expect(result).toBeInstanceOf(RedirectCommand);
    const redirect = result as RedirectCommand;
    expect(TestBed.inject(Router).serializeUrl(redirect.redirectTo)).toBe('/options/display');
    expect(redirect.navigationBehaviorOptions).toEqual({ replaceUrl: true });
  });

  describe('D16 a session that cannot save', () => {
    let harness: RouterTestingHarness;
    const selectedTab = () => harness.routeNativeElement?.querySelector('[role="tab"][aria-selected="true"]')?.textContent?.trim() ?? '';

    beforeEach(async () => {
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        providers: [
          provideRouter([{ path: 'options/:tab', component: OptionsPageComponent, canMatch: [optionsTabGuard] }])
        ]
      });
      TestBed.overrideComponent(OptionsPageComponent, { set: { imports: [
        PageHeaderComponent, PageContentDirective, MatTabGroup, MatTab, MatTabContent,
        DisplayTabStub, UnitsTabStub, NotificationsTabStub, ConnectionTabStub, ConfigurationsTabStub
      ] } });
      // A read-only account: the store as it is, with read-only access.
      Object.assign(TestBed.inject(ConfigService), { access: signal(READ_ONLY_ACCESS) });
      harness = await RouterTestingHarness.create();
    });

    const tabLabels = () => [...harness.routeNativeElement?.querySelectorAll('[role="tab"]') ?? []].map(tab => tab.textContent?.trim());

    it('has no Configurations tab', async () => {
      await harness.navigateByUrl('/options/display', OptionsPageComponent);

      expect(tabLabels()).not.toContain('Configurations');
    });

    it('opens it by its address, to say why', async () => {
      await harness.navigateByUrl('/options/configurations', OptionsPageComponent);

      expect(selectedTab()).toBe('Configurations');
    });
  });
});
