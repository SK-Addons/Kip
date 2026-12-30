import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { beforeEach, describe, expect, it, MockInstance, vi } from 'vitest';
import { NgGridStackWidget } from 'gridstack/dist/angular';
import { DashboardService } from './dashboard.service';
import { loadDashboards } from '../../../test-helpers/config.test-helper';

describe('DashboardService', () => {
  let service: DashboardService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(DashboardService);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  it.each([{ active: 2, opened: 2 }, { active: null, opened: 0 }])('goes to the active dashboard, or to the first one without any: %o', ({ active, opened }) => {
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    service.activeDashboard.set(active);

    service.navigateToActive();

    expect(navigate).toHaveBeenCalledExactlyOnceWith(['/dashboard', opened]);
  });

  describe('changing the dashboard', () => {
    let navigate: MockInstance<Router['navigate']>;

    beforeEach(() => {
      navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
      loadDashboards(['a', 'b', 'c'].map(id => ({ id, configuration: [] })));
    });

    it.each([{ from: 1, next: 0, previous: 2 }, { from: 0, next: 2, previous: 1 }, { from: 2, next: 1, previous: 0 }])('goes around the list: %o', ({ from, next, previous }) => {
      service.activeDashboard.set(from);

      service.navigateToNextDashboard();
      expect(navigate).toHaveBeenLastCalledWith(['/dashboard', next], expect.anything());
      service.navigateToPreviousDashboard();
      expect(navigate).toHaveBeenLastCalledWith(['/dashboard', previous], expect.anything());
    });

    it('keeps the dashboard that is being edited', () => {
      service.setEditMode(true);

      service.navigateToNextDashboard();
      service.navigateToPreviousDashboard();

      expect(navigate).not.toHaveBeenCalled();
    });
  });

  it('gives every duplicated widget a new UUID, group children included', () => {
    const widget = (id: string, children?: NgGridStackWidget[]): NgGridStackWidget => ({
      id,
      props: { widgetProperties: { type: 'x', uuid: id, config: {} } },
      ...(children ? { subGridOpts: { children } } : {})
    });
    loadDashboards([
      { id: 'd-0', name: 'Main', configuration: [widget('top'), widget('group', [widget('child')])] }
    ]);

    const newIndex = service.duplicate('d-0', 'Copy', '', false);

    const copy = service.dashboards()[newIndex].configuration as NgGridStackWidget[];
    const group = copy[1];
    const child = group.subGridOpts!.children![0] as NgGridStackWidget;
    const ids = [copy[0].id, group.id, child.id];
    expect(ids).not.toContain('top');
    expect(ids).not.toContain('group');
    expect(ids).not.toContain('child');
    expect(new Set(ids).size).toBe(3);
    expect(child.props?.widgetProperties?.uuid).toBe(child.id);
    const original = service.dashboards()[0].configuration as NgGridStackWidget[];
    expect((original[1].subGridOpts!.children![0] as NgGridStackWidget).id).toBe('child');
  });

  it('keeps the same dashboard active when one is moved, and stays within the list when one is deleted', () => {
    loadDashboards(['a', 'b', 'c'].map(id => ({ id, configuration: [] })));
    service.activeDashboard.set(2);

    service.move(2, 0);
    expect(service.dashboards().map(({ id }) => id)).toEqual(['c', 'a', 'b']);
    expect(service.activeDashboard()).toBe(0);

    service.activeDashboard.set(2);
    service.delete('b');
    TestBed.tick();
    expect(service.activeDashboard()).toBe(1);
  });

  it('keeps the same dashboard active when one before it is deleted', () => {
    loadDashboards(['a', 'b', 'c', 'd'].map(id => ({ id, configuration: [] })));
    service.activeDashboard.set(2);

    service.delete('a');
    TestBed.tick();
    expect(service.dashboards()[service.activeDashboard()!].id).toBe('c');
  });

  it('keeps its own copy of the widgets of a copied group', () => {
    const child: NgGridStackWidget = {
      id: 'child', x: 2, y: 3, w: 4, h: 5,
      props: { widgetProperties: { type: 'widget-label', uuid: 'child', config: { title: 'Child' } } }
    };
    const group: NgGridStackWidget = {
      id: 'group', w: 6, h: 8, minW: 3, minH: 4, component: 'group-widget',
      props: { widgetProperties: { type: 'group-widget', uuid: 'group', config: { title: 'Group' } } },
      subGridOpts: { children: [child] }
    };

    service.setWidgetClipboardFromNode(group);
    child.props!.widgetProperties!.config.title = 'Edited later';

    const [copied] = service.widgetClipboard()!.subGridOpts!.children as NgGridStackWidget[];
    expect(copied).toMatchObject({ x: 2, y: 3, w: 4, h: 5 });
    expect(copied.props?.widgetProperties?.config.title).toBe('Child');
    expect(service.widgetClipboard()).toMatchObject({ w: 6, h: 8, minW: 3, minH: 4 });
  });

  it('does not make a group of a copied widget', () => {
    service.setWidgetClipboardFromNode({
      id: 'widget', props: { widgetProperties: { type: 'widget-label', uuid: 'widget', config: {} } }
    });

    expect(service.widgetClipboard()).not.toHaveProperty('subGridOpts');
  });
});

describe('DashboardService, isDashboardPage', () => {
  @Component({ template: '' })
  class PageComponent {}

  it('follows the page, and waits for the first one', async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([{ path: '**', component: PageComponent }])] });
    const service = TestBed.inject(DashboardService);
    const router = TestBed.inject(Router);
    expect(service.isDashboardPage()).toBe(false);

    for (const [url, expected] of [
      ['/dashboard/2', true], ['/settings', false], ['/chartplotter/0?x=1', true], ['/help/dashboards.md', false], ['/', true]
    ] as const) {
      await router.navigateByUrl(url);
      expect(service.isDashboardPage(), url).toBe(expected);
    }
  });
});

describe('DashboardService, lastCycle', () => {
  @Component({ template: '' })
  class PageComponent {}

  it('tells a swipe to the next or previous dashboard from any other way to open one, through the redirect to the Chartplotter too', async () => {
    TestBed.configureTestingModule({
      providers: [provideRouter([
        { path: 'dashboard/:id', redirectTo: 'chartplotter/:id' },
        { path: 'chartplotter/:id', component: PageComponent },
        { path: 'settings', component: PageComponent }
      ])]
    });
    const service = TestBed.inject(DashboardService);
    const router = TestBed.inject(Router);
    loadDashboards(['a', 'b', 'c'].map(id => ({ id, configuration: [] })));
    await router.navigateByUrl('/dashboard/0');
    expect(service.lastCycle()).toBeNull();

    service.navigateToPreviousDashboard();
    await vi.waitFor(() => expect(service.activeDashboard()).toBe(1));
    expect(router.url).toBe('/chartplotter/1');
    const first = service.lastCycle();
    expect(first).not.toBeNull();

    service.navigateToNextDashboard();
    await vi.waitFor(() => expect(service.activeDashboard()).toBe(0));
    expect(service.lastCycle()).not.toBeNull();
    expect(service.lastCycle()).not.toBe(first);

    await router.navigateByUrl('/settings');
    service.navigateToActive();
    await vi.waitFor(() => expect(router.url).toBe('/chartplotter/0'));
    expect(service.lastCycle()).toBeNull();

    service.navigateTo(2);
    await vi.waitFor(() => expect(service.activeDashboard()).toBe(2));
    expect(service.lastCycle()).toBeNull();
  });
});
