import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Subject } from 'rxjs';
import { MatIconTestingModule } from '@angular/material/icon/testing';
import { MatSnackBar, MatSnackBarDismiss, MatSnackBarRef } from '@angular/material/snack-bar';

import { ToastService } from './toast.service';
import { SoundService } from '../platform/sound.service';
import { ToastSnackbarComponent } from '../../kip-ui/shared/toast-snackbar/toast-snackbar.component';

/** A toast on the screen: the snack bar shows one at a time, and a new one closes the one shown. */
interface FakeToast { message: string; open: boolean; closing: Subject<void>; dismiss: () => void; act: () => void }

class MatSnackBarMock {
    public readonly toasts: FakeToast[] = [];
    public openFromComponent = vi.fn().mockImplementation((_: unknown, config: { data: { message: string } }) => {
        this.toasts.filter(toast => toast.open).forEach(toast => toast.dismiss());
        const dismissed = new Subject<MatSnackBarDismiss>();
        const close = (dismissedByAction: boolean): void => {
            if (!toast.open) return;
            toast.open = false;
            dismissed.next({ dismissedByAction });
            dismissed.complete();
        };
        const toast: FakeToast = {
            message: config.data.message,
            open: true,
            closing: new Subject<void>(),
            dismiss: () => close(false),
            act: () => close(true)
        };
        this.toasts.push(toast);
        return {
            afterDismissed: () => dismissed.asObservable(),
            dismiss: () => toast.dismiss(),
            instance: { closing: toast.closing, message: { set: (message: string) => { toast.message = message; } } }
        } as unknown as MatSnackBarRef<ToastSnackbarComponent>;
    });

    /** Closes the toast on the screen, as the user does. */
    public close(): void {
        const shown = this.toasts.find(toast => toast.open);
        shown?.closing.next();
        shown?.dismiss();
    }

    public shown(): string | undefined {
        return this.toasts.find(toast => toast.open)?.message;
    }
}

class SoundServiceMock {
    public play = vi.fn();
}

describe('ToastService', () => {
    let service: ToastService;
    let snackBar: MatSnackBarMock;

    beforeEach(() => {
        TestBed.configureTestingModule({
            providers: [
                ToastService,
                { provide: MatSnackBar, useClass: MatSnackBarMock },
                { provide: SoundService, useClass: SoundServiceMock }
            ]
        });
        service = TestBed.inject(ToastService);
        snackBar = TestBed.inject(MatSnackBar) as unknown as MatSnackBarMock;
    });

    const last = () => vi.mocked(snackBar.openFromComponent).mock.lastCall![1];
    const plays = () => (TestBed.inject(SoundService) as unknown as SoundServiceMock).play;

    it.each([
        ['error', 0, 1],
        ['warning', 0, 1],
        ['completed', 3000, 0],
        ['info', 3000, 0]
    ] as const)('%s decides the look, the duration and the sound', (kind, duration, sounds) => {
        service[kind]('Text');

        expect(last()).toMatchObject({ duration, data: { message: 'Text', severity: kind } });
        expect(last().data.action).toBeUndefined();
        expect(plays()).toHaveBeenCalledTimes(sounds);
    });

    it('offers Undo for 5 s, silently', () => {
        service.undo('Pump deleted');

        expect(last()).toMatchObject({ duration: 5000, data: { message: 'Pump deleted', action: 'Undo' } });
        expect(last().data.cancellable).toBeUndefined();
        expect(plays()).not.toHaveBeenCalled();
    });

    it('asks until answered: only the action accepts', async () => {
        const accepted = service.ask('Enable the plugin?', 'OK');
        expect(last()).toMatchObject({ duration: 0, data: { severity: 'question', action: 'OK', cancellable: true } });
        snackBar.toasts[0].act();
        await expect(accepted).resolves.toBe(true);

        const cancelled = service.ask('Enable the plugin?', 'OK');
        snackBar.close();
        await expect(cancelled).resolves.toBe(false);

        const replaced = service.ask('Enable the plugin?', 'OK');
        service.info('Text');
        await expect(replaced).resolves.toBe(false);
    });

    it('shows the state of KIP itself lower than the other toasts', () => {
        service.completed('Saved');
        expect(last().panelClass).toBeUndefined();
        service.announce('Access removed');
        expect(last().panelClass).toBe('kip-toast-state');
        service.dismiss();
        service.pin('Connection lost', 'disconnected');
        expect(last().panelClass).toBe('kip-toast-state');
    });

    describe('unread errors', () => {
        it('come back after the toast that covered them, silently, until the user closes them', () => {
            service.error('Not saved');
            service.copied('Path copied');
            expect(snackBar.shown()).toBe('Path copied');

            snackBar.close();
            expect(snackBar.shown()).toBe('Not saved');
            expect(plays()).toHaveBeenCalledTimes(1);

            snackBar.close();
            expect(snackBar.shown()).toBeUndefined();
        });

        it('come back one at a time, the latest first, each once, then the pinned message', () => {
            service.pin('Connection lost', 'disconnected');
            service.error('First');
            service.error('Second');
            service.error('First');
            service.warning('Over');

            const shown = [];
            for (let closed = 0; closed < 4; closed++) {
                snackBar.close();
                shown.push(snackBar.shown());
            }
            expect(shown).toEqual(['First', 'Second', 'Connection lost', undefined]);
        });

        it('are kept up to three, the latest ones', () => {
            ['1', '2', '3', '4'].forEach(message => service.error(message));

            const shown = [];
            for (let closed = 0; closed < 3; closed++) {
                snackBar.close();
                shown.push(snackBar.shown());
            }
            expect(shown).toEqual(['3', '2', undefined]);
        });

        it('are not shown again while on the screen, and are once closed', () => {
            service.error('Refused');
            service.error('Refused');
            expect(snackBar.openFromComponent).toHaveBeenCalledTimes(1);
            expect(plays()).toHaveBeenCalledTimes(1);

            snackBar.close();
            service.error('Refused');
            expect(snackBar.shown()).toBe('Refused');
        });

        it('are settled by a success that covers them, and the others still come back', () => {
            service.error('Earlier');
            service.error('Not renamed');
            service.completed('Renamed');

            snackBar.close();

            expect(snackBar.shown()).toBe('Earlier');
        });

        it('are the only ones to come back: a covered warning does not', () => {
            service.warning('Read-only');
            service.info('Text');
            snackBar.close();

            expect(snackBar.shown()).toBeUndefined();
        });

        it('are forgotten when the user changes, and the pinned message stays', () => {
            service.pin('Connection lost', 'disconnected');
            service.error('Not saved');
            service.info('Text');

            service.dismiss();

            expect(snackBar.shown()).toBe('Connection lost');
            snackBar.close();
            expect(snackBar.shown()).toBeUndefined();
        });
    });

    describe('pinned message', () => {
        it('stays until KIP unpins it', () => {
            service.pin('Touch the screen', 'info');
            expect(snackBar.shown()).toBe('Touch the screen');

            service.unpin();
            expect(snackBar.shown()).toBeUndefined();
        });

        it('comes back after a toast shown over it', () => {
            service.pin('Touch the screen', 'info');
            service.completed('Connected');
            expect(snackBar.shown()).toBe('Connected');

            snackBar.close();

            expect(snackBar.shown()).toBe('Touch the screen');
        });

        it('does not come back once the user closed it', () => {
            service.pin('Connection lost', 'info');
            snackBar.close();

            service.completed('Saved');
            snackBar.close();

            expect(snackBar.shown()).toBeUndefined();
        });

        it('changes its text in place, also while another toast shows over it, and not once closed', () => {
            service.pin('Attempt 1', 'info');
            service.updatePinned('Attempt 2');
            expect(snackBar.shown()).toBe('Attempt 2');
            expect(snackBar.openFromComponent).toHaveBeenCalledTimes(1);

            service.completed('Saved');
            service.updatePinned('Attempt 3');
            expect(snackBar.shown()).toBe('Saved');
            snackBar.close();
            expect(snackBar.shown()).toBe('Attempt 3');

            snackBar.close();
            service.updatePinned('Attempt 4');
            expect(snackBar.shown()).toBeUndefined();
        });

        it('waits for the toast shown to close', () => {
            service.completed('Connected');
            service.pin('Touch the screen', 'info');
            expect(snackBar.shown()).toBe('Connected');

            snackBar.close();

            expect(snackBar.shown()).toBe('Touch the screen');
        });

        it('stays away once unpinned, after a toast shown over it', () => {
            service.pin('Touch the screen', 'info');
            service.completed('Connected');
            service.unpin();

            snackBar.close();

            expect(snackBar.shown()).toBeUndefined();
        });

        it('is replaced by a new message, and shown once for the same one', () => {
            service.pin('Touch for sounds', 'info');
            service.pin('Touch for sounds', 'info');
            service.pin('Touch for sounds and screen', 'info');

            expect(snackBar.shown()).toBe('Touch for sounds and screen');
            expect(snackBar.openFromComponent).toHaveBeenCalledTimes(2);
        });
    });
});

// Material tells a toast closed only after its exit animation: what happens meanwhile needs the real snack bar.
describe('ToastService, while a closed toast leaves the screen', () => {
    let service: ToastService;

    beforeEach(() => {
        TestBed.configureTestingModule({ imports: [MatIconTestingModule], providers: [{ provide: SoundService, useClass: SoundServiceMock }] });
        service = TestBed.inject(ToastService);
    });

    const messages = () => [...document.querySelectorAll('.mat-mdc-snack-bar-container .message')].map(label => label.textContent?.trim());
    const shows = async (...expected: string[]) => {
        await vi.waitFor(() => {
            TestBed.tick();
            expect(messages()).toEqual(expected);
        });
    };
    afterEach(async () => {
        service.dismiss();
        await shows();
    });

    const close = () => document.querySelector<HTMLButtonElement>('.close')!.click();

    it('an error the user closed does not come back after a toast shown meanwhile', async () => {
        service.error('Not saved');
        await shows('Not saved');
        close();
        service.warning('Read-only');
        await shows('Read-only');

        close();

        await shows();
    });

    it('a pinned message the user closed does not come back after a toast shown meanwhile', async () => {
        service.pin('Connection lost', 'disconnected');
        await shows('Connection lost');
        close();
        service.warning('Read-only');
        await shows('Read-only');

        close();

        await shows();
    });

    it.each([
        ['the user closed it', close],
        ['the session ended', () => service.dismiss()]
    ])('the same error raised again shows again: %s', async (_why, leave) => {
        service.error('Not saved');
        await shows('Not saved');
        leave();
        service.error('Not saved');
        await vi.waitFor(() => {
            TestBed.tick();
            expect(document.querySelector('[mat-exit]')).toBeNull();
        });

        expect(messages()).toEqual(['Not saved']);
    });

    it('an error covered by another toast comes back', async () => {
        service.error('Not saved');
        await shows('Not saved');
        service.warning('Read-only');
        await shows('Read-only');

        close();

        await shows('Not saved');
    });
});
