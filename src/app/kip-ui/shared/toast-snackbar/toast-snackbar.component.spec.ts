import { ComponentFixture, TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';
import { MAT_SNACK_BAR_DATA, MatSnackBarRef } from '@angular/material/snack-bar';
import { By } from '@angular/platform-browser';
import { ToastSnackbarComponent, ToastSnackbarData } from './toast-snackbar.component';

class MatSnackBarRefMock {
    public dismiss = vi.fn();
    public dismissWithAction = vi.fn();
}

describe('ToastSnackbarComponent', () => {
    let fixture: ComponentFixture<ToastSnackbarComponent>;
    let snackBarRef: MatSnackBarRefMock;

    const createComponent = (data: ToastSnackbarData): void => {
        TestBed.resetTestingModule();
        TestBed.configureTestingModule({
            imports: [ToastSnackbarComponent],
            providers: [
                { provide: MAT_SNACK_BAR_DATA, useValue: data },
                { provide: MatSnackBarRef, useClass: MatSnackBarRefMock }
            ]
        });

        fixture = TestBed.createComponent(ToastSnackbarComponent);
        snackBarRef = TestBed.inject(MatSnackBarRef) as unknown as MatSnackBarRefMock;
        fixture.detectChanges();
    };

    it('shows a lost connection with its own icon and title', () => {
        createComponent({ message: 'WebSocket connection failed. Retry attempt 2...', severity: 'disconnected' });
        const element = fixture.nativeElement as HTMLElement;

        expect(element.querySelector('.icon')?.textContent?.trim()).toBe('signal_disconnected');
        expect(element.querySelector('.toast-title')?.textContent?.trim()).toBe('Connection Lost');
    });

    it('shows only OK for a message the user acknowledges', () => {
        createComponent({ message: 'Ask an administrator.', action: 'OK', severity: 'problem', acknowledgeOnly: true });
        const labels = [...(fixture.nativeElement as HTMLElement).querySelectorAll('button')].map(button => button.textContent?.trim());

        expect(labels).toEqual(['OK']);
    });

    it.each([[undefined, 1], [false, 0]])('has a close button unless it is not closable (%s)', (closable, buttons) => {
        createComponent({ message: 'Tap anywhere.', severity: 'issue', closable });

        expect((fixture.nativeElement as HTMLElement).querySelectorAll('.toast-close')).toHaveLength(buttons);
    });

    it('renders action button when action label exists', () => {
        createComponent({ message: 'Plugin disabled', action: 'Enable Plugin', severity: 'issue' });

        const actionButton = fixture.debugElement.query(By.css('button[matSnackBarAction]'));
        expect(actionButton).toBeTruthy();
        expect((actionButton.nativeElement as HTMLButtonElement).textContent?.trim()).toBe('Enable Plugin');
    });

    it('does not render action button when action is missing', () => {
        createComponent({ message: 'Saved', severity: 'confirmation' });

        const actionGroup = fixture.debugElement.query(By.css('.button-group'));
        expect(actionGroup).toBeFalsy();
    });

    it('clicking action button triggers dismissWithAction', () => {
        createComponent({ message: 'Plugin disabled', action: 'Enable Plugin', severity: 'issue' });

        const actionButton = fixture.debugElement.query(By.css('button[matSnackBarAction]'));
        actionButton.nativeElement.click();

        expect(snackBarRef.dismissWithAction).toHaveBeenCalled();
        expect(snackBarRef.dismiss).not.toHaveBeenCalled();
    });

    it('clicking close button triggers dismiss only', () => {
        createComponent({ message: 'Plugin disabled', severity: 'issue' });

        const closeButton = fixture.debugElement.query(By.css('.toast-close'));
        closeButton.nativeElement.click();

        expect(snackBarRef.dismiss).toHaveBeenCalled();
        expect(snackBarRef.dismissWithAction).not.toHaveBeenCalled();
    });
});
