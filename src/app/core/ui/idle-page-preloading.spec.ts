import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { IdleLoaderService, LoadOrder } from '../platform/idle-loader.service';
import { IdlePagePreloading, PRELOADED } from './idle-page-preloading';

describe('IdlePagePreloading', () => {
  const idle = { load: vi.fn<IdleLoaderService['load']>() };
  const load = vi.fn(() => of('page'));

  beforeEach(() => {
    load.mockClear();
    idle.load.mockReset().mockResolvedValue(undefined);
    TestBed.configureTestingModule({ providers: [{ provide: IdleLoaderService, useValue: idle }] });
  });

  it('leaves a marked page to the idle loader', async () => {
    TestBed.inject(IdlePagePreloading).preload({ path: 'options', data: PRELOADED }, load).subscribe();
    expect(load).not.toHaveBeenCalled();
    expect(idle.load).toHaveBeenCalledExactlyOnceWith(expect.any(Function), LoadOrder.Pages);

    await idle.load.mock.calls[0][0]();
    expect(load).toHaveBeenCalledOnce();
  });

  it('leaves alone a page that is not marked', () => {
    TestBed.inject(IdlePagePreloading).preload({ path: 'chartplotter/:id' }, load).subscribe();

    expect(idle.load).not.toHaveBeenCalled();
  });
});
