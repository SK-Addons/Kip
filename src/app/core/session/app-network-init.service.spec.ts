import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BehaviorSubject, Subject, of } from 'rxjs';

import { LocalConfigService } from '../config/local-config.service';
import { configAccessFor } from '../config/config-access';
import { AppNetworkInitService, TSessionStartOutcome } from './app-network-init.service';
import { SignalKConnectionService } from '../signalk/signalk-connection.service';
import { AuthenticationService } from './authentication.service';
import { SsoSignInService } from './sso-sign-in.service';
import { StartupProblem, StartupRetryService } from './startup-retry.service';
import { ConnectionState, ConnectionStateMachine, IConnectionStatus } from '../signalk/connection-state-machine.service';
import type { TConfigStatus } from '../config/config.service';
import { DialogService } from '../ui/dialog.service';
import { computed, signal } from '@angular/core';
import type { TSessionKind, TSkUserLevel } from '../interfaces/signalk-auth.interfaces';
import { fakeAuthSignals, sessionOf } from '../../../test-helpers/session.test-helper';
import { DeviceAccessService } from './device-access.service';

describe('AppNetworkInitService', () => {
    let service: AppNetworkInitService;

    const state$ = new BehaviorSubject<ConnectionState>(ConnectionState.Disconnected);
    const status = (message: string) => ({ message }) as IConnectionStatus;
    const status$ = new BehaviorSubject<IConnectionStatus>(status('Not connected'));

    const mockConnection = {
        initializeConnection: vi.fn().mockResolvedValue(undefined),
        serverServiceEndpoint$: new BehaviorSubject({ operation: 0, httpServiceUrl: null })
    };

    const session = signal(sessionOf('unknown'));
    const mockAuth = {
        ...fakeAuthSignals(session),
        refreshLoginStatus: vi.fn(),
        cancelDeviceAccessRequest: vi.fn(),
        logout: vi.fn().mockResolvedValue(undefined),
        consumeDeviceAccessEnded: vi.fn(() => false),
        identityChanged$: new Subject<void>()
    };
    /** The session the server reports at startup. */
    const startWith = (kind: TSessionKind, level: TSkUserLevel | null = kind === 'user' || kind === 'device' ? 'readwrite' : null): void => {
        session.set(sessionOf(kind, { level }));
        mockAuth.refreshLoginStatus.mockResolvedValue(sessionOf(kind, { level }));
    };
    const mockSso = { autoSignIn: vi.fn(), signIn: vi.fn(), resetAutoAttempts: vi.fn() };
    const mockDialogs = {
        openSignInDialog: vi.fn(),
        openDeviceAccessDialog: vi.fn(),
        openDeviceAccessWaitDialog: vi.fn(),
        openChoiceDialog: vi.fn().mockReturnValue(of(true)),
        closeAll: vi.fn().mockResolvedValue(undefined)
    };

    const mockConnectionStateMachine = {
        state$,
        status$,
        currentState: ConnectionState.Disconnected,
        isHTTPConnected: vi.fn().mockReturnValue(false),
        enableWebSocketMode: vi.fn(),
        stopWebSocket: vi.fn(),
        startWebSocketConnection: vi.fn()
    };

    /** The configuration ConfigService finds for the session: here, one that loads. */
    const configStatus = signal<TConfigStatus>('ready');
    const mockConfig = {
        status: configStatus,
        access: computed(() => configAccessFor(session())),
        loadForSession: vi.fn().mockResolvedValue({ kind: 'loaded', document: {} })
    };

    const mockDeviceAccess = { resume: vi.fn().mockResolvedValue(undefined), request: vi.fn() };

    const mockDatasetService = {
        waitUntilReady: vi.fn().mockResolvedValue(undefined)
    };
    /** The session's first start: here, it gives a configuration at once. */
    const firstStart = vi.fn().mockResolvedValue(async () => true);
    const configurationReady = vi.fn();
    const olderFound = vi.fn();
    const startFresh = vi.fn();

    /** Tries again at once, and keeps what failed: the waits and the message have their own spec. */
    let problems: string[];
    const retry = {
        untilDone: vi.fn(async (step: () => Promise<unknown>): Promise<unknown> => {
            for (;;) {
                try {
                    return await step();
                } catch (error) {
                    if (!(error instanceof StartupProblem)) throw error;
                    problems.push(error.told);
                }
            }
        })
    };

    let fonts: PropertyDescriptor | undefined;

    afterEach(() => {
        if (fonts) Object.defineProperty(document, 'fonts', fonts); else delete (document as { fonts?: unknown }).fonts;
    });

    beforeEach(() => {
        startWith('open'); // no sign-in involved, unless a test sets one
        problems = [];
        mockConfig.loadForSession.mockClear();
        mockAuth.logout.mockClear();
        state$.next(ConnectionState.Disconnected);
        mockConnectionStateMachine.currentState = ConnectionState.Disconnected;
        mockConnectionStateMachine.isHTTPConnected.mockReturnValue(false);
        mockConnection.initializeConnection.mockReset().mockResolvedValue(undefined);
        mockDatasetService.waitUntilReady.mockClear();
        firstStart.mockClear();
        olderFound.mockReset();
        startFresh.mockReset();
        configStatus.set('ready');
        fonts = Object.getOwnPropertyDescriptor(document, 'fonts');
        Object.defineProperty(document, 'fonts', { configurable: true, value: { load: vi.fn().mockResolvedValue([]) } });
        mockConnectionStateMachine.isHTTPConnected.mockClear();
        mockConnectionStateMachine.enableWebSocketMode.mockClear();
        mockConnectionStateMachine.startWebSocketConnection.mockClear();

        TestBed.configureTestingModule({
            providers: [
                AppNetworkInitService,
                { provide: SignalKConnectionService, useValue: mockConnection },
                { provide: AuthenticationService, useValue: mockAuth },
            { provide: SsoSignInService, useValue: mockSso },
                { provide: ConnectionStateMachine, useValue: mockConnectionStateMachine },
                { provide: DialogService, useValue: mockDialogs },
                { provide: StartupRetryService, useValue: retry },
                { provide: DeviceAccessService, useValue: mockDeviceAccess }
            ]
        });
        service = TestBed.inject(AppNetworkInitService);
    });

    /** Someone signs in while KIP waits. */
    const become = (kind: 'user' | 'device') => {
        session.set(sessionOf(kind, { name: 'someone', level: 'readwrite' }));
        mockAuth.identityChanged$.next();
    };

    /** The user signs in with the dialog. */
    const signsIn = () => {
        become('user');
        return of('signed-in');
    };

    /** Runs the whole startup, as SessionScopeService does: the app's part, the sign-in when needed, the session's part. */
    const start = async (): Promise<TSessionStartOutcome | 'leaving'> => {
        await service.initNetworkServices();
        if (service.needsSignIn() && await service.signIn() === 'leaving') return 'leaving';
        return service.startSession({ config: mockConfig, firstStart, olderFound, startFresh, configurationReady, datasets: mockDatasetService });
    };

    it('should be created', () => {
        expect(service).toBeTruthy();
    });

    describe('sign-in at startup', () => {
        const storeConnection = (signInExpected: boolean): void =>
            TestBed.inject(LocalConfigService).setSignInExpected(signInExpected);
        afterEach(() => localStorage.clear());

        const signedInExpected = (): boolean => JSON.parse(localStorage.getItem('connectionConfig') ?? '{}').signInExpected;

        beforeEach(() => mockDialogs.openSignInDialog.mockReset());

        it('U-A6 follows again, once the session starts, a new name that waits for approval', async () => {
            mockDeviceAccess.resume.mockClear();
            startWith('device');
            expect(await start()).toBe('start');
            expect(mockDeviceAccess.resume).toHaveBeenCalledOnce();
        });

        it('C2 loads the configuration from the server for a signed-in user, without asking to sign in', async () => {
            storeConnection(true);
            startWith('user');
            expect(await start()).toBe('start');
            expect(mockConfig.loadForSession).toHaveBeenCalled();
            expect(mockDialogs.openSignInDialog).not.toHaveBeenCalled();
        });

        it('C5 L-A2 asks to sign in over the startup spinner, then goes on as the user', async () => {
            storeConnection(false);
            startWith('signed-out');
            mockDialogs.openSignInDialog.mockImplementation(() => signsIn());
            expect(await start()).toBe('start');
            expect(mockDialogs.openSignInDialog).toHaveBeenCalledWith(true, undefined);
            expect(mockConfig.loadForSession).toHaveBeenCalled();
            expect(mockConnectionStateMachine.enableWebSocketMode).toHaveBeenCalled();
        });

        it('asks again, saying why, when the browser did not keep the sign-in', async () => {
            storeConnection(true);
            startWith('signed-out');
            mockDialogs.openSignInDialog.mockReturnValueOnce(of('signed-in'))
                .mockImplementation(() => signsIn());

            expect(await start()).toBe('start');

            expect(mockDialogs.openSignInDialog).toHaveBeenCalledTimes(2);
            expect(mockDialogs.openSignInDialog).toHaveBeenLastCalledWith(true, expect.stringContaining('cookies'));
        });

        it('asks again when the sign-in closes without an answer', async () => {
            storeConnection(true);
            startWith('signed-out');
            mockDialogs.openSignInDialog.mockReturnValueOnce(of(undefined)).mockImplementation(() => signsIn());

            expect(await start()).toBe('start');
            expect(mockDialogs.openSignInDialog).toHaveBeenCalledTimes(2);
        });

        it.each(['approved', 'denied'] as const)('D12 requests device access from the startup dialog (%s)', async outcome => {
            storeConnection(true);
            startWith('signed-out');
            mockDialogs.openSignInDialog.mockReturnValueOnce(of('request-device')).mockImplementation(() => signsIn());
            mockDialogs.openDeviceAccessDialog.mockReturnValue(of('Mast'));
            const waitClosed = new Subject<boolean>();
            mockDialogs.openDeviceAccessWaitDialog.mockReturnValue({ afterClosed: () => waitClosed, close: () => { waitClosed.next(true); waitClosed.complete(); } });
            mockDeviceAccess.request.mockImplementation(async () => {
                if (outcome === 'approved') become('device');
                return outcome;
            });

            await start();

            expect(mockDeviceAccess.request).toHaveBeenCalledWith('Mast');
            if (outcome === 'approved') {
                expect(mockDialogs.openSignInDialog).toHaveBeenCalledTimes(1);
            } else {
                // Denied: told, then back to the sign-in dialog (signed in on the second try here).
                expect(mockDialogs.openChoiceDialog).toHaveBeenCalledWith(expect.objectContaining({ title: 'Device access denied' }));
                expect(mockDialogs.openSignInDialog).toHaveBeenCalledTimes(2);
            }
        });

      describe('with SSO', () => {
        const sso = { enabled: true, autoLogin: true, loginUrl: '/signalk/v1/auth/oidc/login', providerName: 'SSO' };
        const startWithSso = (kind: TSessionKind, autoLogin: boolean): void => {
          startWith(kind);
          session.set(sessionOf(kind, { sso: { ...sso, autoLogin } }));
          mockAuth.refreshLoginStatus.mockResolvedValue(session());
        };
        beforeEach(() => {
          mockSso.autoSignIn.mockReset();
          mockSso.signIn.mockReset();
          mockSso.resetAutoAttempts.mockReset();
        });

        it('D14 goes to the provider by itself when the server asks for it', async () => {
          storeConnection(true);
          startWithSso('signed-out', true);
          mockSso.autoSignIn.mockReturnValue('redirected');
          // The page leaves for the provider: the app does not start on it.
          expect(await start()).toBe('leaving');
          expect(mockSso.autoSignIn).toHaveBeenCalled();
          expect(mockDialogs.openSignInDialog).not.toHaveBeenCalled();
          // The page is leaving: this startup does not go on.
          expect(mockConfig.loadForSession).not.toHaveBeenCalled();
          expect(mockConnectionStateMachine.enableWebSocketMode).not.toHaveBeenCalled();
        });

        it('D15 does not go to the provider by itself after a Sign out', async () => {
          storeConnection(false);
          startWithSso('signed-out', true);
          mockDialogs.openSignInDialog.mockImplementation(() => signsIn());
          await start();
          expect(mockSso.autoSignIn).not.toHaveBeenCalled();
          expect(mockDialogs.openSignInDialog).toHaveBeenCalledWith(true, undefined);
        });

        it('R4 does not send back to the provider a user for whom nothing opens: they choose', async () => {
          startWithSso('user', true);
          storeConnection(true);
          mockDialogs.openSignInDialog.mockImplementationOnce(() => of('continue'));

          expect(await service.signIn(undefined, mockAuth.identity())).toBe('done');

          expect(mockSso.autoSignIn).not.toHaveBeenCalled();
          expect(mockDialogs.openSignInDialog).toHaveBeenCalled();
        });

        it.each(['exhausted', 'framed'] as const)('E11 shows the sign-in dialog when automatic SSO is refused (%s)', async outcome => {
          storeConnection(true);
          startWithSso('signed-out', true);
          mockSso.autoSignIn.mockReturnValue(outcome);
          mockDialogs.openSignInDialog.mockImplementation(() => signsIn());
          await start();
          expect(mockDialogs.openSignInDialog).toHaveBeenCalledWith(true, undefined);
        });

        it('D13 sends the page to the provider when the user chooses SSO, and remembers signing in', async () => {
          storeConnection(false);
          startWithSso('signed-out', false);
          mockDialogs.openSignInDialog.mockReturnValue(of('sso'));
          expect(await start()).toBe('leaving');
          expect(mockSso.autoSignIn).not.toHaveBeenCalled();
          expect(mockSso.signIn).toHaveBeenCalledWith(expect.objectContaining({ providerName: 'SSO' }));
          expect(signedInExpected()).toBe(true);
          expect(mockConnectionStateMachine.enableWebSocketMode).not.toHaveBeenCalled();
        });

        it('D13 asks again, saying why, when the page around KIP does not let it leave', async () => {
          storeConnection(false);
          startWithSso('signed-out', false);
          vi.spyOn(console, 'warn').mockImplementation(() => undefined);
          mockSso.signIn.mockImplementationOnce(() => { throw new Error('SecurityError'); });
          mockDialogs.openSignInDialog.mockReturnValueOnce(of('sso')).mockImplementation(() => signsIn());

          expect(await start()).toBe('start');

          expect(mockDialogs.openSignInDialog).toHaveBeenLastCalledWith(true, expect.stringContaining('own tab'));
        });

        it('E11 starts the automatic attempts over once a user session comes back', async () => {
          storeConnection(true);
          startWithSso('user', true);
          await start();
          expect(mockSso.resetAutoAttempts).toHaveBeenCalled();
        });
      });

        it('C4 asks to sign in on a readable server only when this device signs in, and remembers continuing without', async () => {
            storeConnection(true);
            startWith('anonymous');
            mockDialogs.openSignInDialog.mockReturnValue(of('continue'));
            expect(await start()).toBe('start');
            expect(mockDialogs.openSignInDialog).toHaveBeenCalledWith(true, undefined);
            expect(signedInExpected()).toBe(false);

            mockDialogs.openSignInDialog.mockClear();
            await start();
            expect(mockDialogs.openSignInDialog).not.toHaveBeenCalled();
            expect(mockConfig.loadForSession).toHaveBeenCalled(); // this browser's configuration
        });

        it('C2/C6 runs the first start during the startup when the server has no configuration for the user or device yet', async () => {
            storeConnection(true);
            startWith('user');
            mockConfig.loadForSession.mockResolvedValueOnce({ kind: 'missing' }).mockResolvedValueOnce({ kind: 'missing' });
            let firstStartDone = false;
            firstStart.mockResolvedValueOnce(async () => { firstStartDone = true; return true; });
            mockDatasetService.waitUntilReady.mockImplementationOnce(async () => expect(firstStartDone).toBe(true));

            expect(await start()).toBe('start');

            expect(firstStart).toHaveBeenCalledOnce();
        });

        it('R1 tries again to save the first configuration, without asking its question again', async () => {
            startWith('user');
            const missing = { kind: 'missing' };
            mockConfig.loadForSession.mockResolvedValueOnce(missing).mockResolvedValueOnce(missing).mockResolvedValueOnce(missing);
            const save = vi.fn().mockResolvedValueOnce(false).mockResolvedValue(true);
            firstStart.mockResolvedValueOnce(save);

            expect(await start()).toBe('start');

            expect(save).toHaveBeenCalledTimes(2);
            expect(firstStart).toHaveBeenCalledTimes(1);
            expect(problems).toEqual([expect.stringContaining('could not save')]);
        });

        it('R1 keeps the dashboards made on another display while the question waited', async () => {
            startWith('user');
            mockConfig.loadForSession.mockResolvedValueOnce({ kind: 'missing' }); // then 'loaded'
            const save = vi.fn().mockResolvedValue(true);
            firstStart.mockResolvedValueOnce(save);

            expect(await start()).toBe('start');

            expect(save).not.toHaveBeenCalled();
        });

        it('E4 follows an access lost while the question waited', async () => {
            startWith('user');
            mockConfig.loadForSession
                .mockResolvedValueOnce({ kind: 'missing' })
                .mockResolvedValueOnce({ kind: 'error', status: 401 });
            firstStart.mockResolvedValueOnce(vi.fn().mockResolvedValue(false));

            expect(await start()).toBe('refused');
        });

        it('C1/C8 D10 starts without sign-in when the server security is off, with the configuration in the browser', async () => {
            storeConnection(true);
            startWith('open');
            expect(await start()).toBe('start');
            expect(mockDialogs.openSignInDialog).not.toHaveBeenCalled();
            expect(mockConfig.loadForSession).toHaveBeenCalled();
        });

        describe('when the server refuses the configuration (401)', () => {
            it('E4 E6 says so, and opens nothing for this user or device', async () => {
                storeConnection(true);
                startWith('user');
                mockConfig.loadForSession.mockResolvedValueOnce({ kind: 'error', status: 401 });

                expect(await start()).toBe('refused');

                expect(mockConnectionStateMachine.enableWebSocketMode).not.toHaveBeenCalled();
            });

            it('E4 continuing without signing in leaves the refused user behind', async () => {
                mockDialogs.openSignInDialog.mockReturnValue(of('continue'));
                startWith('user');

                await service.signIn('Your session has ended.', mockAuth.identity());

                expect(mockDialogs.openSignInDialog).toHaveBeenCalledWith(true, 'Your session has ended.');
                expect(mockAuth.logout).toHaveBeenCalled();
                expect(signedInExpected()).toBe(false);
            });
        });

        it('L-D1 a sign-in in another tab ends the startup sign-in, also while the display waits for its approval', async () => {
            storeConnection(true);
            startWith('signed-out');
            mockDialogs.openSignInDialog.mockReturnValueOnce(of('request-device'));
            mockDialogs.openDeviceAccessDialog.mockReturnValue(of('Mast'));
            const waitClosed = new Subject<boolean>();
            mockDialogs.openDeviceAccessWaitDialog.mockReturnValue({ afterClosed: () => waitClosed, close: vi.fn() });
            mockDialogs.closeAll.mockImplementationOnce(async () => { waitClosed.next(false); waitClosed.complete(); });
            let answer: (outcome: string) => void = () => undefined;
            mockDeviceAccess.request.mockImplementation(() => new Promise(resolve => answer = resolve));
            mockAuth.cancelDeviceAccessRequest.mockImplementationOnce(() => answer('cancelled'));
            const signingIn = service.signIn();
            await vi.waitFor(() => expect(mockDeviceAccess.request).toHaveBeenCalled());

            become('user');

            expect(await signingIn).toBe('done');
            expect(mockDialogs.openSignInDialog).toHaveBeenCalledTimes(1);
        });

        it('L-D1 asks nothing when someone signed in just before', async () => {
            startWith('user');

            expect(await service.signIn('Your session has ended.')).toBe('done');

            expect(mockDialogs.openSignInDialog).not.toHaveBeenCalled();
        });

        it('L-D1 a refused user who signs in again in another tab ends the sign-in, once their session was gone', async () => {
            startWith('user');
            const dialog = new Subject<undefined>();
            mockDialogs.openSignInDialog.mockReturnValue(dialog);
            mockDialogs.closeAll.mockImplementationOnce(async () => { dialog.next(undefined); dialog.complete(); });
            const signingIn = service.signIn(undefined, mockAuth.identity());

            const { identityChanged$ } = mockAuth;
            const user = session();
            session.set(sessionOf('signed-out'));
            identityChanged$.next();
            session.set(user);
            identityChanged$.next();

            expect(await signingIn).toBe('done');
            expect(mockDialogs.openSignInDialog).toHaveBeenCalledTimes(1);
        });

        it('E6 says at the sign-in that the device access ended', async () => {
            startWith('signed-out');
            mockAuth.consumeDeviceAccessEnded.mockReturnValueOnce(true);
            mockDialogs.openSignInDialog.mockImplementation(() => signsIn());

            await start();

            expect(mockDialogs.openSignInDialog).toHaveBeenCalledWith(true, expect.stringContaining('device access'));
        });

    });

    it('shows the startup steps under the spinner until the app starts', async () => {
        const statusLine = document.createElement('p');
        statusLine.id = 'loader-status';
        document.body.appendChild(statusLine);
        let shownWhileConnecting = '';
        mockConnection.initializeConnection.mockImplementationOnce(async () => {
            shownWhileConnecting = statusLine.textContent ?? '';
        });

        await start();

        expect(shownWhileConnecting).toBe('Connecting to the Signal K server...');
        expect(statusLine.textContent).toBe('Loading history...');
        expect(service.startupStep()).toBe('Loading history...');
        statusLine.remove();
    });

    describe('R1 when the server or the connection fails: the step is tried again, and KIP opens nothing meanwhile', () => {
        it('the server does not answer', async () => {
            mockConnection.initializeConnection.mockRejectedValueOnce(new Error('TimeoutError: Timeout has occurred'));

            expect(await start()).toBe('start');

            expect(problems).toEqual(['Cannot reach the Signal K server.']);
            expect(mockConnection.initializeConnection).toHaveBeenCalledTimes(2);
        });

        it('the server answers, but not who is signed in', async () => {
            startWith('user');
            mockAuth.refreshLoginStatus.mockResolvedValueOnce(sessionOf('unknown'));

            expect(await start()).toBe('start');

            expect(problems).toEqual(['Cannot reach the Signal K server.']);
        });

        it.each([
            [500, 'The Signal K server could not read your configuration.'],
            [undefined, 'Cannot reach the Signal K server.']
        ])('the configuration cannot be read (%s)', async (status, told) => {
            startWith('user');
            mockConfig.loadForSession.mockResolvedValueOnce({ kind: 'error', status });

            expect(await start()).toBe('start');

            expect(problems).toEqual([told]);
            expect(mockConfig.loadForSession).toHaveBeenCalledTimes(2);
            expect(mockConnectionStateMachine.startWebSocketConnection).toHaveBeenCalledOnce();
        });

        it('says the configuration is ready before it waits for the history', async () => {
            configurationReady.mockClear();

            await start();

            expect(configurationReady).toHaveBeenCalledOnce();
            expect(configurationReady.mock.invocationCallOrder[0]).toBeGreaterThan(mockConfig.loadForSession.mock.invocationCallOrder[0]);
            expect(configurationReady.mock.invocationCallOrder[0]).toBeLessThan(mockDatasetService.waitUntilReady.mock.invocationCallOrder[0]);
        });

        it('opens nothing for someone who is gone meanwhile', async () => {
            startWith('user');
            retry.untilDone.mockResolvedValueOnce(null);

            expect(await service.startSession({ config: mockConfig, firstStart, olderFound, startFresh, configurationReady, datasets: mockDatasetService })).toBe('start');

            expect(mockConnectionStateMachine.startWebSocketConnection).not.toHaveBeenCalled();
        });
    });

    describe('E9 the configuration of an older KIP', () => {
        const older = { kind: 'loaded', document: { app: { configVersion: 12 } }, previousFile: true };
        const start = () => service.startSession({ config: mockConfig, firstStart, olderFound, startFresh, configurationReady, datasets: mockDatasetService });

        beforeEach(() => {
            startWith('user');
            configStatus.set('upgrade-required');
            mockConfig.loadForSession.mockResolvedValueOnce(older);
        });

        it('goes on with it when the user upgrades: the session does the upgrade', async () => {
            olderFound.mockResolvedValueOnce('upgrade');

            expect(await start()).toBe('start');

            expect(olderFound).toHaveBeenCalledExactlyOnceWith({ ...older, kind: 'older' });
            expect(mockConfig.loadForSession).toHaveBeenCalledOnce();
        });

        it('starts on the fresh configuration, once it is saved', async () => {
            const save = vi.fn().mockResolvedValue(true);
            olderFound.mockResolvedValueOnce(save);

            expect(await start()).toBe('start');

            expect(save).toHaveBeenCalledOnce();
        });

        it('leaves the configuration another display upgraded while the question waited', async () => {
            const save = vi.fn().mockResolvedValue(true);
            olderFound.mockImplementationOnce(async () => { configStatus.set('ready'); return save; });

            expect(await start()).toBe('start');

            expect(save).not.toHaveBeenCalled();
        });

        it('asks a read-only user too', async () => {
            startWith('user', 'readonly');
            mockConfig.loadForSession.mockResolvedValueOnce(older);
            const show = vi.fn().mockResolvedValue(true);
            olderFound.mockResolvedValueOnce(show);

            expect(await start()).toBe('start');

            expect(show).toHaveBeenCalledOnce();
        });
    });

    describe('R4 a configuration KIP cannot use', () => {
        const unusable = { kind: 'unusable', why: 'Your configuration comes from a newer, unsupported version of KIP.', document: {} };
        const start = () => service.startSession({ config: mockConfig, firstStart, olderFound, startFresh, configurationReady, datasets: mockDatasetService });

        beforeEach(() => {
            startWith('user');
            mockConfig.loadForSession.mockResolvedValueOnce(unusable);
        });

        it('starts on the fresh configuration, once it is saved', async () => {
            mockConfig.loadForSession.mockResolvedValueOnce(unusable);
            const save = vi.fn().mockResolvedValue(true);
            startFresh.mockResolvedValueOnce(save);

            expect(await start()).toBe('start');

            expect(startFresh).toHaveBeenCalledExactlyOnceWith(unusable);
            expect(save).toHaveBeenCalledOnce();
            expect(mockConnectionStateMachine.startWebSocketConnection).toHaveBeenCalledOnce();
        });

        it('opens nothing when the user cancels', async () => {
            startFresh.mockResolvedValueOnce('canceled');

            expect(await start()).toBe('canceled');

            expect(mockConnectionStateMachine.startWebSocketConnection).not.toHaveBeenCalled();
        });

        it('reads it again when asked to', async () => {
            startFresh.mockResolvedValueOnce('again');

            expect(await start()).toBe('start');

            expect(mockConfig.loadForSession).toHaveBeenCalledTimes(2);
        });
    });
});
