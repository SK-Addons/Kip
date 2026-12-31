import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cwd } from 'node:process';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';
import { MatIconTestingModule } from '@angular/material/icon/testing';
import { MAT_SNACK_BAR_DATA, MatSnackBarRef } from '@angular/material/snack-bar';
import { MatIcon } from '@angular/material/icon';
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
            imports: [ToastSnackbarComponent, MatIconTestingModule],
            providers: [
                { provide: MAT_SNACK_BAR_DATA, useValue: data },
                { provide: MatSnackBarRef, useClass: MatSnackBarRefMock }
            ]
        });

        fixture = TestBed.createComponent(ToastSnackbarComponent);
        snackBarRef = TestBed.inject(MatSnackBarRef) as unknown as MatSnackBarRefMock;
        fixture.detectChanges();
    };

    it.each([
        ['error', 'Error'],
        ['warning', 'Warning'],
        ['completed', 'Completed'],
        ['info', 'Information'],
        ['question', 'Question'],
        ['disconnected', 'Connection lost']
    ] as const)('shows %s with its title and its own icon, which KIP has', (severity, title) => {
        createComponent({ message: 'Text', severity });
        const icon = fixture.debugElement.query(By.directive(MatIcon)).injector.get(MatIcon).svgIcon;

        expect((fixture.nativeElement as HTMLElement).querySelector('.title')?.textContent?.trim()).toBe(title);
        expect(icon).toBe(`toast-${severity}`);
        expect(readFileSync(join(cwd(), 'src/assets/svg/icons.svg'), 'utf-8')).toContain(`<svg id="${icon}"`);
    });

    it.each([[undefined, ['Undo']], [true, ['Undo', 'Cancel']]])('shows Cancel beside the action only when asked for (%s)', (cancellable, expected) => {
        createComponent({ message: 'Pump deleted', action: 'Undo', severity: 'info', cancellable });
        const labels = [...(fixture.nativeElement as HTMLElement).querySelectorAll('button')].map(button => button.textContent?.trim());

        expect(labels).toEqual(expected);
    });

    it.each([[undefined, 1], [false, 0]])('has a close button unless it is not closable (%s)', (closable, buttons) => {
        createComponent({ message: 'Tap anywhere.', severity: 'warning', closable });

        expect((fixture.nativeElement as HTMLElement).querySelectorAll('.close')).toHaveLength(buttons);
    });

    it('renders action button when action label exists', () => {
        createComponent({ message: 'Plugin disabled', action: 'Enable Plugin', severity: 'warning' });

        const actionButton = fixture.debugElement.query(By.css('button[matSnackBarAction]'));
        expect(actionButton).toBeTruthy();
        expect((actionButton.nativeElement as HTMLButtonElement).textContent?.trim()).toBe('Enable Plugin');
    });

    it('does not render action button when action is missing', () => {
        createComponent({ message: 'Saved', severity: 'completed' });

        const actionGroup = fixture.debugElement.query(By.css('.actions'));
        expect(actionGroup).toBeFalsy();
    });

    it('clicking action button triggers dismissWithAction', () => {
        createComponent({ message: 'Plugin disabled', action: 'Enable Plugin', severity: 'warning' });

        const actionButton = fixture.debugElement.query(By.css('button[matSnackBarAction]'));
        actionButton.nativeElement.click();

        expect(snackBarRef.dismissWithAction).toHaveBeenCalled();
        expect(snackBarRef.dismiss).not.toHaveBeenCalled();
    });

    it('clicking close button triggers dismiss only', () => {
        createComponent({ message: 'Plugin disabled', severity: 'warning' });

        const closeButton = fixture.debugElement.query(By.css('.close'));
        closeButton.nativeElement.click();

        expect(snackBarRef.dismiss).toHaveBeenCalled();
        expect(snackBarRef.dismissWithAction).not.toHaveBeenCalled();
    });
});
