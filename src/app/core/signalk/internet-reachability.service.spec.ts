import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi, afterEach } from 'vitest';
import { EMPTY, Subject } from 'rxjs';
import { AppLifecycleService, IAppResume } from '../platform/app-lifecycle.service';
import { ConnectionStateMachine } from './connection-state-machine.service';
import { InternetReachabilityService } from './internet-reachability.service';

describe('InternetReachabilityService', () => {
    let service: InternetReachabilityService;
    let resumed$: Subject<IAppResume>;

    beforeEach(() => {
        resumed$ = new Subject<IAppResume>();
        TestBed.configureTestingModule({
            providers: [
                InternetReachabilityService,
                { provide: AppLifecycleService, useValue: { resumed$ } },
                {
                    provide: ConnectionStateMachine,
                    useValue: {
                        status$: EMPTY,
                    },
                },
            ],
        });
    });

    const start = (): void => { service = TestBed.inject(InternetReachabilityService); };

    afterEach(() => {
        service.ngOnDestroy();
        vi.useRealTimers();
        vi.restoreAllMocks();
    });

    it('marks internet as available after successful probe', async () => {
        vi.spyOn(window, 'fetch').mockReturnValue(Promise.resolve({ status: 204 } as Response));

        start();
        await Promise.resolve();
        await Promise.resolve();

        expect(service.isReachable()).toBe(true);
        expect(service.internetAvailable()).toBe(true);
        expect(window.fetch).toHaveBeenCalledTimes(1);
    });

    it('treats opaque probe response as reachable', async () => {
        vi.spyOn(window, 'fetch').mockReturnValue(Promise.resolve({ type: 'opaque', status: 0 } as Response));

        start();
        await Promise.resolve();
        await Promise.resolve();

        expect(service.isReachable()).toBe(true);
        expect(service.internetAvailable()).toBe(true);
    });

    it('retries after failure and recovers on next successful probe', async () => {
        vi.useFakeTimers();
        try {
            const fetchSpy = vi
                .spyOn(window, 'fetch')
                .mockReturnValueOnce(Promise.reject(new Error('offline')))
                .mockReturnValueOnce(Promise.resolve({ status: 204 } as Response));

            start();
            await Promise.resolve();
            await Promise.resolve();

            expect(service.isReachable()).toBe(false);
            expect(service.internetAvailable()).toBe(false);

            await vi.advanceTimersByTimeAsync(5000);

            expect(fetchSpy.mock.calls.length).toBeGreaterThanOrEqual(2);
            expect(service.isReachable()).toBe(true);
            expect(service.internetAvailable()).toBe(true);
        } finally {
            vi.useRealTimers();
        }
    });

    it.each(['before', 'after'])('stops checking when its page closes %s the answer', async when => {
        vi.useFakeTimers();
        const fetchSpy = vi.spyOn(window, 'fetch').mockResolvedValue({ status: 204 } as Response);
        start();
        if (when === 'after') await vi.advanceTimersByTimeAsync(0);
        service.ngOnDestroy();

        await vi.advanceTimersByTimeAsync(200_000);

        expect(fetchSpy).toHaveBeenCalledOnce();
    });

    it('checks again when KIP comes back', async () => {
        const fetchSpy = vi.spyOn(window, 'fetch').mockReturnValue(Promise.resolve({ status: 204 } as Response));
        start();
        await Promise.resolve();
        await Promise.resolve();

        resumed$.next({ hiddenForMs: 60_000 });
        await Promise.resolve();

        expect(fetchSpy).toHaveBeenCalledTimes(2);
    });
});
