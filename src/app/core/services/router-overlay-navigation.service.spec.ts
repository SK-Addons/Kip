import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { provideRouter, Router } from '@angular/router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SessionScopeService } from '../session/session-scope.service';
import { DialogService } from './dialog.service';
import { RouterOverlayNavigationService } from './router-overlay-navigation.service';

describe('RouterOverlayNavigationService', () => {
  let dialogs: DialogService;
  /** A session shows. */
  const shown = signal(false);

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideRouter([{ path: '**', children: [] }]), { provide: SessionScopeService, useValue: { shown } }] });
    TestBed.inject(RouterOverlayNavigationService);
    dialogs = TestBed.inject(DialogService);
  });

  it.each([
    ['closes the dialogs of a session', true, 0],
    ['keeps the startup dialogs, which wait for an answer', false, 1]
  ])('when the page changes, %s', async (_, session, open) => {
    shown.set(session);
    dialogs.openFirstStartDialog({ olderConfig: true, browserConfig: false, device: false }).subscribe();
    const { openDialogs } = TestBed.inject(MatDialog);
    const [dialog] = openDialogs;

    await TestBed.inject(Router).navigateByUrl('/elsewhere');

    await vi.waitFor(() => expect(TestBed.inject(MatDialog).openDialogs).toHaveLength(open));
    dialog.close();
  });
});
