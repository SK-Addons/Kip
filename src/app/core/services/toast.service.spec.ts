import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BehaviorSubject, Subject } from 'rxjs';
import { MatSnackBar, MatSnackBarRef } from '@angular/material/snack-bar';

import { ToastService } from './toast.service';
import { SettingsService } from './settings.service';
import { UserActivationService } from './user-activation.service';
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
            dismiss: () => toast.dismiss()
        } as unknown as MatSnackBarRef<ToastSnackbarComponent>;
    });

    public shown(): string | undefined {
        return this.toasts.find(toast => toast.open)?.message;
    }
}

class SettingsServiceMock {
    public readonly cfg = { sound: { disableSound: true } };

    public getNotificationServiceConfigAsO() {
        return new BehaviorSubject(this.cfg).asObservable();
    }

    public getNotificationConfig() {
        return this.cfg;
    }
}

describe('ToastService', () => {
    let service: ToastService;
    let snackBar: MatSnackBarMock;

    beforeEach(() => {
        TestBed.configureTestingModule({
            providers: [
                ToastService,
                { provide: MatSnackBar, useClass: MatSnackBarMock },
                { provide: SettingsService, useClass: SettingsServiceMock }
            ]
        });
        service = TestBed.inject(ToastService);
        snackBar = TestBed.inject(MatSnackBar) as unknown as MatSnackBarMock;
    });

    it('should be created', () => {
        expect(service).toBeTruthy();
    });

    it('show passes action into snackbar data and returns MatSnackBarRef', () => {
        const ref = service.show('Plugin disabled', 0, true, 'warn', 'Enable Plugin');

        expect(snackBar.openFromComponent).toHaveBeenCalled();
        const openArgs = vi.mocked(snackBar.openFromComponent).mock.lastCall;
        expect(openArgs).toBeDefined();
        expect(openArgs![0]).toBe(ToastSnackbarComponent);
        expect(openArgs![1].data.action).toBe('Enable Plugin');
        expect(openArgs![1].data.message).toBe('Plugin disabled');
        expect(ref).toBeTruthy();
    });

    it('show updates lastSnack including action', () => {
        service.show('Plugin disabled', 0, true, 'warn', 'Enable Plugin');

        const lastSnack = service.lastSnack();
        expect(lastSnack).toBeTruthy();
        expect(lastSnack?.action).toBe('Enable Plugin');
        expect(lastSnack?.severity).toBe('warn');
    });

    describe('pinned message', () => {
        it('stays until KIP unpins it', () => {
            service.pin('Touch the screen', 'warn');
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

    it('asks the user to touch the screen when the browser blocks the sound', async () => {
        TestBed.resetTestingModule();
        TestBed.configureTestingModule({
            providers: [
                { provide: MatSnackBar, useClass: MatSnackBarMock },
                { provide: SettingsService, useValue: Object.assign(new SettingsServiceMock(), { cfg: { sound: { disableSound: false } } }) }
            ]
        });
        vi.spyOn(HTMLMediaElement.prototype, 'play').mockRejectedValue(new DOMException('Blocked', 'NotAllowedError'));
        vi.spyOn(console, 'debug').mockImplementation(() => undefined);
        const activation = TestBed.inject(UserActivationService);

        TestBed.inject(ToastService).show('Alarm', 1000, false);

        await vi.waitFor(() => expect(activation.waiting()).toEqual(['sound']));
        vi.restoreAllMocks();
    });
});
