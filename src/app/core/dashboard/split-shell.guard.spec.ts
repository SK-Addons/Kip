import { EnvironmentInjector, inject } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Route, Router, UrlSegment, UrlTree } from '@angular/router';
import { ConfigService } from '../config/config.service';
import { fakeConfigService, IFakeConfigService } from '../../../test-helpers/config.test-helper';
import { SessionScopeService } from '../session/session-scope.service';
import { splitShellGuard } from './split-shell.guard';

describe('splitShellGuard', () => {
    let config: IFakeConfigService;
    let router: Router;
    let createUrlTreeMock: ReturnType<typeof vi.fn>;
    let defaultTree: UrlTree;

    const runGuard = (segments: string[]) => TestBed.runInInjectionContext(() => splitShellGuard({} as Route, segments.map(s => new UrlSegment(s, {})), {} as never));

    beforeEach(() => {
        createUrlTreeMock = vi.fn().mockName("Router.createUrlTree");
        router = {
            createUrlTree: createUrlTreeMock
        } as unknown as Router;
        defaultTree = {} as UrlTree;
        createUrlTreeMock.mockReturnValue(defaultTree);

        config = fakeConfigService({ splitShellEnabled: false });
        TestBed.configureTestingModule({
            providers: [
                { provide: ConfigService, useValue: config },
                { provide: SessionScopeService, useFactory: () => { const session = inject(EnvironmentInjector); return { injector: () => session }; } },
                { provide: Router, useValue: router }
            ]
        });
    });

    it('normalizes root URL to chartplotter/0 when split-shell is enabled', () => {
        config.setSettings({ splitShellEnabled: true });

        const result = runGuard([]);

        expect(createUrlTreeMock).toHaveBeenCalledWith(['chartplotter', '0']);
        expect(result).toBe(defaultTree);
    });

    it('normalizes root URL to dashboard/0 when split-shell is disabled', () => {
        config.setSettings({ splitShellEnabled: false });

        const result = runGuard([]);

        expect(createUrlTreeMock).toHaveBeenCalledWith(['dashboard', '0']);
        expect(result).toBe(defaultTree);
    });

    it('normalizes /chartplotter without id to /chartplotter/0 when split-shell is enabled', () => {
        config.setSettings({ splitShellEnabled: true });

        const result = runGuard(['chartplotter']);

        expect(createUrlTreeMock).toHaveBeenCalledWith(['chartplotter', '0']);
        expect(result).toBe(defaultTree);
    });

    it('normalizes /dashboard without id to /chartplotter/0 when split-shell is enabled', () => {
        config.setSettings({ splitShellEnabled: true });

        const result = runGuard(['dashboard']);

        expect(createUrlTreeMock).toHaveBeenCalledWith(['chartplotter', '0']);
        expect(result).toBe(defaultTree);
    });

    it('normalizes /chartplotter without id to /dashboard/0 when split-shell is disabled', () => {
        config.setSettings({ splitShellEnabled: false });

        const result = runGuard(['chartplotter']);

        expect(createUrlTreeMock).toHaveBeenCalledWith(['dashboard', '0']);
        expect(result).toBe(defaultTree);
    });

    it('redirects /dashboard/:id to /chartplotter/:id when split-shell is enabled', () => {
        config.setSettings({ splitShellEnabled: true });

        const result = runGuard(['dashboard', '3']);

        expect(createUrlTreeMock).toHaveBeenCalledWith(['chartplotter', '3']);
        expect(result).toBe(defaultTree);
    });

    it('redirects /chartplotter/:id to /dashboard/:id when split-shell is disabled', () => {
        config.setSettings({ splitShellEnabled: false });

        const result = runGuard(['chartplotter', '4']);

        expect(createUrlTreeMock).toHaveBeenCalledWith(['dashboard', '4']);
        expect(result).toBe(defaultTree);
    });

    it('allows /chartplotter/:id when split-shell is enabled', () => {
        config.setSettings({ splitShellEnabled: true });

        const result = runGuard(['chartplotter', '1']);

        expect(result).toBe(true);
        expect(createUrlTreeMock).not.toHaveBeenCalled();
    });

    it('allows /dashboard/:id when split-shell is disabled', () => {
        config.setSettings({ splitShellEnabled: false });

        const result = runGuard(['dashboard', '1']);

        expect(result).toBe(true);
        expect(createUrlTreeMock).not.toHaveBeenCalled();
    });

    it('L-A7 keeps the dashboard asked for while the configuration could not be loaded', () => {
        config.setSettings({ splitShellEnabled: false });
        config.dashboards.set([{ id: 'blank', configuration: [] }]);
        config.status.set('loading');

        expect(runGuard(['dashboard', '3'])).toBe(true);
    });

    it.each([
        ['a page that does not exist', ['nowhere']],
        ['a dashboard past the last one', ['dashboard', '10']],
        ['a dashboard that is not a number', ['dashboard', 'helm']],
        ['a negative dashboard', ['chartplotter', '-1']]
    ])('L-A7 sends %s to the first dashboard', (_, segments) => {
        for (const [splitShellEnabled, place] of [[false, 'dashboard'], [true, 'chartplotter']] as const) {
            config.setSettings({ splitShellEnabled });

            expect(runGuard(segments)).toBe(defaultTree);
            expect(createUrlTreeMock).toHaveBeenLastCalledWith([place, '0']);
        }
    });
});
