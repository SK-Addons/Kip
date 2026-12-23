import { Service, signal } from '@angular/core';

/**
 * Tells the app that something is being moved or resized: a widget, or a dashboard tile in Settings. What starts the
 * drag sets it. Gestures, side bars and menus then wait for its end.
 */
@Service({ autoProvided: false })
export class DragStateService {
  public readonly isDragging = signal(false);
}
