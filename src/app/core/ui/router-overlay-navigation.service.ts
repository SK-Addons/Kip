import { DestroyRef, Injectable, inject } from '@angular/core';
import { NavigationStart, Router } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { MatBottomSheet } from '@angular/material/bottom-sheet';
import { filter } from 'rxjs/operators';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { SessionScopeService } from '../session/session-scope.service';

@Injectable({
  providedIn: 'root'
})
export class RouterOverlayNavigationService {
  private readonly _router = inject(Router);
  private readonly _dialog = inject(MatDialog);
  private readonly _bottomSheet = inject(MatBottomSheet);
  private readonly _sessionScope = inject(SessionScopeService);
  private readonly _destroyRef = inject(DestroyRef);

  constructor() {
    this._router.events
      .pipe(
        filter((event): event is NavigationStart => event instanceof NavigationStart),
        takeUntilDestroyed(this._destroyRef)
      )
      .subscribe(() => {
        // Without a session, the dialogs are the startup's (the sign-in, a first start's question) and KIP waits for
        // their answer: a step back in the browser does not answer for the user.
        if (!this._sessionScope.shown()) return;
        this._dialog.closeAll();
        this._bottomSheet.dismiss();
      });
  }
}
