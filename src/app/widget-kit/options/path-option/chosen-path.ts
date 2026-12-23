import type { Signal } from '@angular/core';
import { toObservable } from '@angular/core/rxjs-interop';
import { debounce, type Observable, of, skip, timer } from 'rxjs';

/** How long the user stops typing before the path counts as chosen: a path can be the start of a longer one. */
const TYPING_MS = 350;

/**
 * The path of a field each time the user has chosen one: at once when picked in the list or cleared, after a pause when
 * typed. To call in an injection context.
 *
 * @param path The text of the field.
 * @param picked Whether the text comes from the list.
 * @returns The path chosen; not the one the field opens with.
 * @example chosenPath(this.path, this.picked).pipe(takeUntilDestroyed()).subscribe(path => this.settle(path));
 */
export function chosenPath<P extends string | null>(path: Signal<P>, picked: Signal<boolean>): Observable<P> {
  return toObservable(path).pipe(skip(1), debounce(text => text && !picked() ? timer(TYPING_MS) : of(0)));
}
