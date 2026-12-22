import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BehaviorSubject, Subject, of } from 'rxjs';
import { Router } from '@angular/router';

import { LocalConfigService } from '../config/local-config.service';
import { ConfigService } from '../config/config.service';
import { configAccessFor } from '../config/config-access';
import { AppNetworkInitService } from './app-initNetwork.service';
import { SignalKConnectionService } from './signalk-connection.service';
import { AuthenticationService } from '../session/authentication.service';
import { SsoSignInService } from '../session/sso-sign-in.service';
import { ConnectionState, ConnectionStateMachine, IConnectionStatus } from './connection-state-machine.service';
import { SignalKDeltaService } from './signalk-delta.service';
import { DataService } from './data.service';
import { InternetReachabilityService } from './internet-reachability.service';
import { DatasetStreamService } from './dataset-stream.service';
import { WidgetDatasetOrchestratorService } from './widget-dataset-orchestrator.service';
import { DialogService } from './dialog.service';
import { Injector, signal } from '@angular/core';
import type { TSessionKind, TSkUserLevel } from '../interfaces/signalk-auth.interfaces';
import { sessionOf } from '../../../test-helpers/session.test-helper';

describe('AppNetworkInitService', () => {
    let service: AppNetworkInitService;

    const state$ = new BehaviorSubject<ConnectionState>(ConnectionState.Disconnected);
    const status = (message: string) => ({ message }) as IConnectionStatus;
    const status$ = new BehaviorSubject<IConnectionStatus>(status('Not connected'));

    const mockConnection = {
        initializeConnection: vi.fn().mockResolvedValue(undefined),
        serverServiceEndpoint$: new BehaviorSubject({ operation: 0, httpServiceUrl: null })
    };

    const isSignedIn = signal(false);
    const session = signal(sessionOf('unknown'));
    const mockAuth = {
        isSignedIn,
        session,
        refreshLoginStatus: vi.fn(),
        requestDeviceAccess: vi.fn(),
        cancelDeviceAccessRequest: vi.fn(),
        logout: vi.fn().mockResolvedValue(undefined),
        isDeviceSession: signal(false),
        deviceAccessRefused: vi.fn(),
        identity: signal('none'),
        identityChanged$: new Subject<void>()
    };
    /** The session the server reports at startup. */
    const startWith = (kind: TSessionKind, level: TSkUserLevel | null = kind === 'user' || kind === 'device' ? 'readwrite' : null): void => {
        isSignedIn.set(kind === 'user' || kind === 'device');
        session.set(sessionOf(kind, { level }));
        mockAuth.refreshLoginStatus.mockResolvedValue(sessionOf(kind, { level }));
    };
    const mockSso = { autoSignIn: vi.fn(), signIn: vi.fn(), resetAutoAttempts: vi.fn() };
    const mockDialogs = {
        openSignInDialog: vi.fn(),
        openDeviceAccessDialog: vi.fn(),
        openDeviceAccessWaitDialog: vi.fn(),
        openChoiceDialog: vi.fn().mockReturnValue(of(true))
    };

    const mockConnectionStateMachine = {
        state$,
        status$,
        currentState: ConnectionState.Disconnected,
        getHttpRetryWindowMs: vi.fn().mockReturnValue(4321),
        isHTTPConnected: vi.fn().mockReturnValue(false),
        enableWebSocketMode: vi.fn(),
        startWebSocketConnection: vi.fn()
    };

    const mockRouter = {
        navigate: vi.fn().mockResolvedValue(true)
    };

    /** The configuration ConfigService finds for the session: here, one that loads. */
    const mockConfig = {
        access: () => configAccessFor(session()),
        loadForSession: vi.fn().mockResolvedValue({ kind: 'loaded', document: {} })
    };

    const mockInternetReachability = {
        start: vi.fn()
    };

    const mockDatasetService = {
        waitUntilReady: vi.fn().mockResolvedValue(undefined)
    };

    const mockDatasetOrchestrator = {
        pruneOrphanDatasets: vi.fn()
    };

    const mockInjector = {
        get: vi.fn().mockImplementation((token: unknown) => {
            if (token === DatasetStreamService) {
                return mockDatasetService;
            }
            if (token === WidgetDatasetOrchestratorService) {
                return mockDatasetOrchestrator;
            }
            if (token === DialogService) {
                return mockDialogs;
            }
            return null;
        })
    };

    let fonts: PropertyDescriptor | undefined;

    afterEach(() => {
        if (fonts) Object.defineProperty(document, 'fonts', fonts); else delete (document as { fonts?: unknown }).fonts;
    });

    beforeEach(() => {
        startWith('open'); // no sign-in involved, unless a test sets one
        mockConfig.loadForSession.mockClear();
        mockAuth.logout.mockClear();
        state$.next(ConnectionState.Disconnected);
        mockConnectionStateMachine.currentState = ConnectionState.Disconnected;
        mockConnectionStateMachine.isHTTPConnected.mockReturnValue(false);
        mockConnection.initializeConnection.mockReset().mockResolvedValue(undefined);
        mockRouter.navigate.mockClear();
        mockDatasetService.waitUntilReady.mockClear();
        fonts = Object.getOwnPropertyDescriptor(document, 'fonts');
        Object.defineProperty(document, 'fonts', { configurable: true, value: { load: vi.fn().mockResolvedValue([]) } });
        mockConnectionStateMachine.getHttpRetryWindowMs.mockClear();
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
                { provide: Router, useValue: mockRouter },
                { provide: SignalKDeltaService, useValue: {} },
                { provide: DataService, useValue: {} },
                { provide: InternetReachabilityService, useValue: mockInternetReachability },
                { provide: Injector, useValue: mockInjector },
                { provide: ConfigService, useValue: mockConfig }
            ]
        });
        service = TestBed.inject(AppNetworkInitService);
    });

    it('should be created', () => {
        expect(service).toBeTruthy();
    });

    describe('sign-in at startup', () => {
        const storeConnection = (signInExpected: boolean): void =>
            TestBed.inject(LocalConfigService).setSignInExpected(signInExpected);
        afterEach(() => localStorage.clear());

        const signedInExpected = (): boolean => JSON.parse(localStorage.getItem('connectionConfig') ?? '{}').signInExpected;

        beforeEach(() => mockDialogs.openSignInDialog.mockReset());

        it('C2 loads the configuration from the server for a signed-in user, without asking to sign in', async () => {
            storeConnection(true);
            startWith('user');
            expect(await service.initNetworkServices()).toBe('start');
            expect(mockConfig.loadForSession).toHaveBeenCalled();
            expect(mockDialogs.openSignInDialog).not.toHaveBeenCalled();
        });

        it('C5 asks to sign in over the startup spinner, then restarts as the user', async () => {
            storeConnection(false);
            startWith('signed-out');
            mockDialogs.openSignInDialog.mockReturnValue(of('signed-in'));
            const reload = vi.spyOn(service as unknown as { reloadPage: () => void }, 'reloadPage').mockImplementation(() => undefined);
            // The page reloads: the app does not start on it.
            expect(await service.initNetworkServices()).toBe('restart');
            expect(mockDialogs.openSignInDialog).toHaveBeenCalledWith(true);
            expect(reload).toHaveBeenCalled();
            expect(mockConfig.loadForSession).not.toHaveBeenCalled();
            expect(signedInExpected()).toBe(true);
            // The page reloads: this startup does not open the WebSocket.
            expect(mockConnectionStateMachine.enableWebSocketMode).not.toHaveBeenCalled();
        });

        it.each(['approved', 'denied'] as const)('D12 requests device access from the startup dialog (%s)', async outcome => {
            storeConnection(true);
            startWith('signed-out');
            mockDialogs.openSignInDialog.mockReturnValueOnce(of('request-device')).mockReturnValue(of('signed-in'));
            mockDialogs.openDeviceAccessDialog.mockReturnValue(of(true));
            const waitClosed = new Subject<boolean>();
            mockDialogs.openDeviceAccessWaitDialog.mockReturnValue({ afterClosed: () => waitClosed, close: () => { waitClosed.next(true); waitClosed.complete(); } });
            mockAuth.requestDeviceAccess.mockResolvedValue(outcome);
            const reload = vi.spyOn(service as unknown as { reloadPage: () => void }, 'reloadPage').mockImplementation(() => undefined);

            await service.initNetworkServices();

            expect(mockAuth.requestDeviceAccess).toHaveBeenCalledWith(TestBed.inject(LocalConfigService).kipUUID());
            if (outcome === 'approved') {
                expect(reload).toHaveBeenCalledTimes(1);
                expect(mockDialogs.openSignInDialog).toHaveBeenCalledTimes(1);
            } else {
                // Denied: told, then back to the sign-in dialog (signed in on the second try here).
                expect(mockDialogs.openChoiceDialog).toHaveBeenCalledWith(expect.objectContaining({ title: 'Device access denied' }));
                expect(mockDialogs.openSignInDialog).toHaveBeenCalledTimes(2);
                expect(reload).toHaveBeenCalledTimes(1);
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
          expect(await service.initNetworkServices()).toBe('restart');
          expect(mockSso.autoSignIn).toHaveBeenCalled();
          expect(mockDialogs.openSignInDialog).not.toHaveBeenCalled();
          // The page is leaving: this startup does not go on.
          expect(mockConfig.loadForSession).not.toHaveBeenCalled();
          expect(mockConnectionStateMachine.enableWebSocketMode).not.toHaveBeenCalled();
        });

        it('D15 does not go to the provider by itself after a Sign out', async () => {
          storeConnection(false);
          startWithSso('signed-out', true);
          mockDialogs.openSignInDialog.mockReturnValue(of('signed-in'));
          vi.spyOn(service as unknown as { reloadPage: () => void }, 'reloadPage').mockImplementation(() => undefined);
          await service.initNetworkServices();
          expect(mockSso.autoSignIn).not.toHaveBeenCalled();
          expect(mockDialogs.openSignInDialog).toHaveBeenCalledWith(true);
        });

        it.each(['exhausted', 'framed'] as const)('E11 shows the sign-in dialog when automatic SSO is refused (%s)', async outcome => {
          storeConnection(true);
          startWithSso('signed-out', true);
          mockSso.autoSignIn.mockReturnValue(outcome);
          mockDialogs.openSignInDialog.mockReturnValue(of('signed-in'));
          vi.spyOn(service as unknown as { reloadPage: () => void }, 'reloadPage').mockImplementation(() => undefined);
          await service.initNetworkServices();
          expect(mockDialogs.openSignInDialog).toHaveBeenCalledWith(true);
        });

        it('D13 sends the page to the provider when the user chooses SSO, and remembers signing in', async () => {
          storeConnection(false);
          startWithSso('signed-out', false);
          mockDialogs.openSignInDialog.mockReturnValue(of('sso'));
          const reload = vi.spyOn(service as unknown as { reloadPage: () => void }, 'reloadPage').mockImplementation(() => undefined);
          expect(await service.initNetworkServices()).toBe('restart');
          expect(mockSso.autoSignIn).not.toHaveBeenCalled();
          expect(mockSso.signIn).toHaveBeenCalledWith(expect.objectContaining({ providerName: 'SSO' }));
          expect(reload).not.toHaveBeenCalled();
          expect(signedInExpected()).toBe(true);
          expect(mockConnectionStateMachine.enableWebSocketMode).not.toHaveBeenCalled();
        });

        it('E11 starts the automatic attempts over once a user session comes back', async () => {
          storeConnection(true);
          startWithSso('user', true);
          await service.initNetworkServices();
          expect(mockSso.resetAutoAttempts).toHaveBeenCalled();
        });
      });

        it('C4 asks to sign in on a readable server only when this device signs in, and remembers continuing without', async () => {
            storeConnection(true);
            startWith('anonymous');
            mockDialogs.openSignInDialog.mockReturnValue(of('continue'));
            const reload = vi.spyOn(service as unknown as { reloadPage: () => void }, 'reloadPage').mockImplementation(() => undefined);
            expect(await service.initNetworkServices()).toBe('start');
            expect(mockDialogs.openSignInDialog).toHaveBeenCalledWith(true);
            expect(reload).not.toHaveBeenCalled();
            expect(signedInExpected()).toBe(false);

            mockDialogs.openSignInDialog.mockClear();
            await service.initNetworkServices();
            expect(mockDialogs.openSignInDialog).not.toHaveBeenCalled();
            expect(mockConfig.loadForSession).toHaveBeenCalled(); // this browser's configuration
        });

        it('C2/C6 reports a first start when the server has no configuration for the user or device yet', async () => {
            storeConnection(true);
            startWith('user');
            mockConfig.loadForSession.mockResolvedValueOnce({ kind: 'missing', legacyUpgradeAvailable: true });
            await service.initNetworkServices();
            let issue: unknown;
            service.bootstrapIssue$.subscribe(value => issue = value).unsubscribe();
            expect(issue).toMatchObject({ reason: 'missing-shared-config', statusCode: 404, legacyUpgradeAvailable: true });
        });

        it('C1/C8 D10 starts without sign-in when the server security is off, with the configuration in the browser', async () => {
            storeConnection(true);
            startWith('open');
            await service.initNetworkServices();
            expect(mockRouter.navigate).not.toHaveBeenCalled();
            expect(mockDialogs.openSignInDialog).not.toHaveBeenCalled();
            expect(mockConfig.loadForSession).toHaveBeenCalled();
        });

        describe('when the server refuses the configuration (401) during startup', () => {
            it('E4 asks to sign in, then restarts as that user', async () => {
                storeConnection(true);
                startWith('user');
                mockConfig.loadForSession.mockResolvedValueOnce({ kind: 'error', status: 401 });
                mockDialogs.openSignInDialog.mockReturnValue(of('signed-in'));
                const reload = vi.spyOn(service as unknown as { reloadPage: () => void }, 'reloadPage').mockImplementation(() => undefined);

                await service.initNetworkServices();

                expect(mockDialogs.openSignInDialog).toHaveBeenCalledWith(true);
                expect(reload).toHaveBeenCalledTimes(1);
                expect(mockAuth.logout).not.toHaveBeenCalled();
                expect(mockConnectionStateMachine.enableWebSocketMode).not.toHaveBeenCalled();
            });

            it('E6 forgets a device the server refuses, then restarts on the normal choice', async () => {
                storeConnection(false);
                startWith('device');
                mockAuth.isDeviceSession.set(true);
                mockConfig.loadForSession.mockResolvedValueOnce({ kind: 'error', status: 401 });
                const reload = vi.spyOn(service as unknown as { reloadPage: () => void }, 'reloadPage').mockImplementation(() => undefined);

                expect(await service.initNetworkServices()).toBe('restart');
                mockAuth.isDeviceSession.set(false);

                expect(mockAuth.deviceAccessRefused).toHaveBeenCalled();
                expect(mockDialogs.openSignInDialog).not.toHaveBeenCalled();
                expect(reload).toHaveBeenCalledTimes(1);
            });

            it('E4 continuing without signing in leaves the refused session and restarts without an account', async () => {
                storeConnection(true);
                startWith('user');
                mockConfig.loadForSession.mockResolvedValueOnce({ kind: 'error', status: 401 });
                mockDialogs.openSignInDialog.mockReturnValue(of('continue'));
                const reload = vi.spyOn(service as unknown as { reloadPage: () => void }, 'reloadPage').mockImplementation(() => undefined);

                await service.initNetworkServices();

                expect(mockAuth.logout).toHaveBeenCalled();
                expect(reload).toHaveBeenCalledTimes(1);
                expect(signedInExpected()).toBe(false);
            });
        });

    });

    it('leaves out remote sources when this display chose so', async () => {
        TestBed.inject(LocalConfigService).setUnsubscribeRemoteSources(true);
        await service.initNetworkServices();
        expect(mockConnection.initializeConnection).toHaveBeenCalledWith(false);
        localStorage.clear();
    });

    it('should use connection retry window when no timeout is provided', async () => {
        mockConnectionStateMachine.currentState = ConnectionState.HTTPConnected;

        const result = await (service as unknown as {
            waitForHttpRetryCompletion: (timeoutMs?: number) => Promise<ConnectionState | null>;
        }).waitForHttpRetryCompletion();

        expect(mockConnectionStateMachine.getHttpRetryWindowMs).toHaveBeenCalledWith(2000, 10000);
        expect(result).toBe(ConnectionState.HTTPConnected);
    });

    it('should skip connection retry window lookup when explicit timeout is provided', async () => {
        mockConnectionStateMachine.currentState = ConnectionState.PermanentFailure;

        const result = await (service as unknown as {
            waitForHttpRetryCompletion: (timeoutMs?: number) => Promise<ConnectionState | null>;
        }).waitForHttpRetryCompletion(100);

        expect(mockConnectionStateMachine.getHttpRetryWindowMs).not.toHaveBeenCalled();
        expect(result).toBe(ConnectionState.PermanentFailure);
    });

    it('shows the startup steps under the spinner until the app starts', async () => {
        const statusLine = document.createElement('p');
        statusLine.id = 'loader-status';
        document.body.appendChild(statusLine);
        let shownWhileConnecting = '';
        mockConnection.initializeConnection.mockImplementationOnce(async () => {
            status$.next(status('HTTP connection failed. Retrying (1/3)...'));
            shownWhileConnecting = statusLine.textContent ?? '';
        });

        await service.initNetworkServices();
        status$.next(status('Signal K server discovered'));

        expect(shownWhileConnecting).toBe('HTTP connection failed. Retrying (1/3)...');
        expect(statusLine.textContent).toBe('Loading history...');
        statusLine.remove();
    });

    describe('when the first connection attempt fails', () => {
        const bootstrapStatus = () => {
            let last = '';
            service.bootstrapStatus$.subscribe(value => last = value).unsubscribe();
            return last;
        };
        /** The first attempt fails as a request that gets no answer: no HTTP status. */
        const failFirstAttempt = () => {
            mockConnection.initializeConnection.mockRejectedValueOnce(new Error('TimeoutError: Timeout has occurred'));
            mockConnectionStateMachine.currentState = ConnectionState.HTTPRetrying;
        };

        it('waits for the last retry before it gives up and opens the settings', async () => {
            failFirstAttempt();

            const startup = service.initNetworkServices();
            await new Promise(resolve => setTimeout(resolve)); // let the failed attempt run its course
            expect(mockRouter.navigate).not.toHaveBeenCalled();

            state$.next(ConnectionState.PermanentFailure);
            await startup;

            expect(mockRouter.navigate).toHaveBeenCalledWith(['/options']);
            expect(bootstrapStatus()).toBe('degraded');
        });

        it('goes on with the startup when a retry connects', async () => {
            failFirstAttempt();

            const startup = service.initNetworkServices();
            await new Promise(resolve => setTimeout(resolve)); // let the failed attempt run its course
            mockConnectionStateMachine.isHTTPConnected.mockReturnValue(true);
            state$.next(ConnectionState.HTTPConnected);
            await startup;

            expect(mockDatasetService.waitUntilReady).toHaveBeenCalled();
            expect(mockRouter.navigate).not.toHaveBeenCalled();
            expect(bootstrapStatus()).toBe('ready');
        });
    });

    it('prunes orphan datasets once, when the dataset service is first created', () => {
        mockDatasetOrchestrator.pruneOrphanDatasets.mockClear();
        const privateApi = service as unknown as { getDatasetService: () => unknown };

        expect(privateApi.getDatasetService()).toBe(mockDatasetService);
        privateApi.getDatasetService();

        expect(mockDatasetOrchestrator.pruneOrphanDatasets).toHaveBeenCalledTimes(1);
    });
});
