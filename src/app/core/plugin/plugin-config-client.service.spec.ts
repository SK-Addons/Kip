import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, afterEach } from 'vitest';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { SignalKConnectionService } from '../signalk/signalk-connection.service';
import { PluginConfigClientService } from './plugin-config-client.service';

class SignalKConnectionServiceStub {
    public serverUrl = 'http://localhost:3000';
}

describe('PluginConfigClientService', () => {
    let service: PluginConfigClientService;
    let httpMock: HttpTestingController;

    beforeEach(() => {
        TestBed.configureTestingModule({
            imports: [HttpClientTestingModule],
            providers: [
                PluginConfigClientService,
                { provide: SignalKConnectionService, useClass: SignalKConnectionServiceStub }
            ]
        });

        service = TestBed.inject(PluginConfigClientService);
        httpMock = TestBed.inject(HttpTestingController);
    });

    afterEach(() => {
        httpMock.verify();
    });

    it('D16 reads which plugins are there and enabled from the features list every session may read', async () => {
        const promise = service.getPluginStates();
        httpMock.expectOne('http://localhost:3000/signalk/v2/features').flush({
            apis: ['autopilot'],
            plugins: [{ id: 'autopilot', name: 'Autopilot', enabled: true }, { id: 'derived-data', name: 'Derived Data', enabled: false }]
        });
        const states = await promise;
        expect(states).toEqual(new Map([['autopilot', true], ['derived-data', false]]));

        const failing = service.getPluginStates();
        httpMock.expectOne('http://localhost:3000/signalk/v2/features').flush('down', { status: 502, statusText: 'Bad Gateway' });
        expect(await failing).toBeNull();
    });

    const PLUGINS = 'http://localhost:3000/plugins';
    const autopilot = { id: 'autopilot', name: 'Autopilot', data: { configuration: { vendor: 'raymarine', mode: 'auto' }, enabled: false, enableLogging: true } };
    const answered = () => new Promise(resolve => setTimeout(resolve));

    describe('getPlugin', () => {
        it('gives the plugin with its options', async () => {
            const promise = service.getPlugin('autopilot');
            httpMock.expectOne(PLUGINS).flush([{ id: 'tracks', data: {} }, autopilot]);

            expect(await promise).toMatchObject({
                ok: true,
                data: { id: 'autopilot', state: { configuration: { vendor: 'raymarine', mode: 'auto' }, enabled: false, enableLogging: true, enableDebug: false } }
            });
        });

        it('tells a plugin the server does not have from a server that fails', async () => {
            const missing = service.getPlugin('autopilot');
            httpMock.expectOne(PLUGINS).flush([]);
            expect(await missing).toMatchObject({ ok: false, error: { reason: 'not-found' } });

            const failing = service.getPlugin('autopilot');
            httpMock.expectOne(PLUGINS).flush(null, { status: 401, statusText: 'Unauthorized' });
            expect(await failing).toMatchObject({ ok: false, error: { reason: 'unauthorized' } });
        });
    });

    describe('savePluginConfig', () => {
        it('keeps the options the request does not give', async () => {
            const promise = service.savePluginConfig('autopilot', { configuration: { mode: 'wind' } });
            httpMock.expectOne(PLUGINS).flush([autopilot]);
            await answered();

            const save = httpMock.expectOne(`${PLUGINS}/autopilot/config`);
            expect(save.request.method).toBe('POST');
            expect(save.request.body).toEqual({ configuration: { vendor: 'raymarine', mode: 'wind' }, enabled: false, enableLogging: true, enableDebug: false });
            save.flush('"Saved"');
            expect((await promise).ok).toBe(true);
        });

        it.each([
            ['the list fails', null, { status: 500, statusText: 'Server Error' }],
            ['the server could not read them', [{ id: 'autopilot', data: null }], {}]
        ])('saves nothing over options KIP could not read: %s', async (_case, body, status) => {
            const promise = service.savePluginConfig('autopilot', { enabled: true });
            httpMock.expectOne(PLUGINS).flush(body, status);

            expect((await promise).ok).toBe(false);
            httpMock.expectNone(`${PLUGINS}/autopilot/config`);
        });
    });

    it('enables several plugins with the configuration they have, and gives those that failed', async () => {
        const promise = service.enablePlugins(['autopilot', 'tracks', 'gone']);
        httpMock.expectOne(PLUGINS).flush([autopilot, { id: 'tracks', data: {} }]);
        await answered();

        const save = httpMock.expectOne(`${PLUGINS}/autopilot/config`);
        expect(save.request.body).toMatchObject({ configuration: autopilot.data.configuration, enabled: true });
        save.flush('"Saved"');
        httpMock.expectOne(`${PLUGINS}/tracks/config`).flush(null, { status: 500, statusText: 'Server Error' });

        expect(await promise).toEqual(['tracks', 'gone']);
    });
});
