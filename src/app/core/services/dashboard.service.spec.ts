import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { NgGridStackWidget } from 'gridstack/dist/angular';
import { DashboardService } from './dashboard.service';

describe('DashboardService', () => {
  let service: DashboardService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(DashboardService);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  it('gives every duplicated widget a new UUID, group children included', () => {
    const widget = (id: string, children?: NgGridStackWidget[]): NgGridStackWidget => ({
      id,
      input: { widgetProperties: { type: 'x', uuid: id, config: {} } },
      ...(children ? { subGridOpts: { children } } : {})
    });
    service.dashboards.set([
      { id: 'd-0', name: 'Main', configuration: [widget('top'), widget('group', [widget('child')])] }
    ]);

    const newIndex = service.duplicate(0, 'Copy', '', false);

    const copy = service.dashboards()[newIndex].configuration as NgGridStackWidget[];
    const group = copy[1];
    const child = group.subGridOpts!.children![0] as NgGridStackWidget;
    const ids = [copy[0].id, group.id, child.id];
    expect(ids).not.toContain('top');
    expect(ids).not.toContain('group');
    expect(ids).not.toContain('child');
    expect(new Set(ids).size).toBe(3);
    expect(child.input?.widgetProperties?.uuid).toBe(child.id);
    const original = service.dashboards()[0].configuration as NgGridStackWidget[];
    expect((original[1].subGridOpts!.children![0] as NgGridStackWidget).id).toBe('child');
  });
});
