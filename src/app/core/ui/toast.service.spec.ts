import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BehaviorSubject, Subject } from 'rxjs';
import { MatSnackBar, MatSnackBarRef } from '@angular/material/snack-bar';

import { ToastService } from './toast.service';
import { SoundService } from '../platform/sound.service';
import { ToastSnackbarComponent } from '../../kip-ui/shared/toast-snackbar/toast-snackbar.component';

/** A toast on the screen: the snack bar shows one at a time, and a new one closes the one shown. */
interface FakeToast { message: string; open: boolean; dismiss: () => void }

class MatSnackBarMock {
    public readonly toasts: FakeToast[] = [];
    public openFromComponent = vi.fn().mockImplementation((_: unknown, config: { data: { message: string } }) => {
        this.toasts.filter(toast => toast.open).forEach(toast => toast.dismiss());
        const dismissed = new Subject<void>();
        const toast: FakeToast = {
            message: config.data.message,
            open: true,
            dismiss: () => { if (!toast.open) return; toast.open = false; dismissed.next(); dismissed.complete(); }
        };
        this.toasts.push(toast);
        return {
            onAction: () => new BehaviorSubject<void>(undefined).asObservable(),
            afterDismissed: () => dismissed.asObservable(),
            dismiss: () => toast.dismiss(),
            instance: { message: { set: (message: string) => { toast.message = message; } } }
        } as unknown as MatSnackBarRef<ToastSnackbarComponent>;
    });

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

    it('should be created', () => {
        expect(service).toBeTruthy();
    });

    it('show passes action into snackbar data and returns MatSnackBarRef', () => {
        const ref = service.show('Plugin disabled', 0, true, 'issue', 'Enable Plugin');

        expect(snackBar.openFromComponent).toHaveBeenCalled();
        const openArgs = vi.mocked(snackBar.openFromComponent).mock.lastCall;
        expect(openArgs).toBeDefined();
        expect(openArgs![0]).toBe(ToastSnackbarComponent);
        expect(openArgs![1].data.action).toBe('Enable Plugin');
        expect(openArgs![1].data.message).toBe('Plugin disabled');
        expect(openArgs![1].data.severity).toBe('issue');
        expect(ref).toBeTruthy();
    });

    it('shows the state of KIP itself in the middle of the screen, and the other toasts at the top', () => {
        const centered = () => vi.mocked(snackBar.openFromComponent).mock.lastCall![1].panelClass === 'kip-toast-centered';

        service.show('Saved', 1000);
        expect(centered()).toBe(false);
        service.announce('Access removed', 'issue');
        expect(centered()).toBe(true);
        service.dismiss();
        service.pin('Connection lost', 'disconnected');
        expect(centered()).toBe(true);
    });

    describe('pinned message', () => {
        it('stays until KIP unpins it', () => {
            service.pin('Touch the screen', 'issue');
            expect(snackBar.shown()).toBe('Touch the screen');

            service.unpin();
            expect(snackBar.shown()).toBeUndefined();
        });

        it('comes back after a toast shown over it', () => {
            service.pin('Touch the screen');
            const ref = service.show('Connected', 1000);
            expect(snackBar.shown()).toBe('Connected');

            ref.dismiss();

            expect(snackBar.shown()).toBe('Touch the screen');
        });

        it('does not come back once the user closed it', () => {
            service.pin('Connection lost');
            snackBar.toasts[0].dismiss();

            service.show('Saved', 1000).dismiss();

            expect(snackBar.shown()).toBeUndefined();
        });

        it('changes its text in place, also while another toast shows over it, and not once closed', () => {
            service.pin('Attempt 1');
            service.updatePinned('Attempt 2');
            expect(snackBar.shown()).toBe('Attempt 2');
            expect(snackBar.openFromComponent).toHaveBeenCalledTimes(1);

            const over = service.show('Saved', 1000);
            service.updatePinned('Attempt 3');
            expect(snackBar.shown()).toBe('Saved');
            over.dismiss();
            expect(snackBar.shown()).toBe('Attempt 3');

            snackBar.toasts.at(-1)?.dismiss();
            service.updatePinned('Attempt 4');
            expect(snackBar.shown()).toBeUndefined();
        });

        it('waits for the toast shown to close', () => {
            const ref = service.show('Connected', 1000);
            service.pin('Touch the screen');
            expect(snackBar.shown()).toBe('Connected');

            ref.dismiss();

            expect(snackBar.shown()).toBe('Touch the screen');
        });

        it('stays away once unpinned, after a toast shown over it', () => {
            service.pin('Touch the screen');
            const ref = service.show('Connected', 1000);
            service.unpin();

            ref.dismiss();

            expect(snackBar.shown()).toBeUndefined();
        });

        it('is replaced by a new message, and shown once for the same one', () => {
            service.pin('Touch for sounds');
            service.pin('Touch for sounds');
            service.pin('Touch for sounds and screen');

            expect(snackBar.shown()).toBe('Touch for sounds and screen');
            expect(snackBar.openFromComponent).toHaveBeenCalledTimes(2);
        });
    });

    it('plays the toast sound unless the toast is silent', () => {
        const sound = TestBed.inject(SoundService) as unknown as SoundServiceMock;

        service.show('Saved', 1000);
        expect(sound.play).not.toHaveBeenCalled();

        service.show('Disconnected', 1000, false);
        expect(sound.play).toHaveBeenCalledExactlyOnceWith('notification', expect.any(Number));
    });
});
