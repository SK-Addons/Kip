import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { BehaviorSubject, Subject, of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HttpClient } from '@angular/common/http';
import { StorageService } from './storage.service';
import { SignalKConnectionService } from './signalk-connection.service';
import { AuthenticationService } from '../session/authentication.service';

describe('StorageService', () => {
  let service: StorageService;
  let httpMock: { post: ReturnType<typeof vi.fn>; get: ReturnType<typeof vi.fn> };
  let endpoint$: BehaviorSubject<Record<string, unknown>>;

  beforeEach(() => {
    httpMock = { post: vi.fn(), get: vi.fn() };
    endpoint$ = new BehaviorSubject<Record<string, unknown>>({ operation: 0 });
    TestBed.configureTestingModule({
      providers: [
        StorageService,
        { provide: HttpClient, useValue: httpMock },
        {
          provide: SignalKConnectionService,
          useValue: {
            serverServiceEndpoint$: endpoint$,
            serverVersion$: new BehaviorSubject('2.0.0')
          }
        },
        { provide: AuthenticationService, useValue: { isSignedIn: signal(false) } }
      ]
    });
    service = TestBed.inject(StorageService);
    // Force the service ready so removeItem's ensureReady() guard passes.
    service.storageServiceReady$.next(true);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  describe('D9 refused writes', () => {
    it('reports a refused write of the active configuration (Signal K answers 401)', () => {
      let count = 0;
      service.writeRefused$.subscribe(() => count++);
      httpMock.post.mockReturnValue(throwError(() => ({ status: 401 })));
      service.patchConfig('Dashboards', []);
      expect(count).toBe(1);
    });

    it('does not report a refused write to Global, which only admins can write', async () => {
      let count = 0;
      service.writeRefused$.subscribe(() => count++);
      httpMock.post.mockReturnValue(throwError(() => ({ status: 401 })));
      await service.removeItem('global', 'race-config').catch(() => undefined);
      expect(count).toBe(0);
    });
  });

  describe('D2 default configuration template', () => {
    const template = { app: { configVersion: 13 }, dashboards: [{ id: 'd-1' }], theme: { themeName: '' } };
    const withEndpoint = (): void => endpoint$.next({ operation: 0, httpServiceUrl: 'http://boat/signalk/v1/api/' });

    it('reads it from the Global scope, signed in or not', async () => {
      withEndpoint();
      httpMock.get.mockReturnValue(of(template));
      expect(await service.getDefaultConfigTemplate(13, 13)).toEqual(template);
      expect(httpMock.get).toHaveBeenCalledWith('http://boat/signalk/v1/applicationData/global/kip/13/defaultConfigTemplate');
    });

    it('ignores a template of an older configuration version', async () => {
      withEndpoint();
      httpMock.get.mockReturnValue(of({ ...template, app: { configVersion: 12 } }));
      expect(await service.getDefaultConfigTemplate(13, 13)).toBeNull();
    });

    it('answers null when there is none or it cannot be read', async () => {
      withEndpoint();
      httpMock.get.mockReturnValue(throwError(() => ({ status: 404 })));
      expect(await service.getDefaultConfigTemplate(13, 13)).toBeNull();
    });

    it('ignores an incomplete template', async () => {
      withEndpoint();
      httpMock.get.mockReturnValue(of({ app: { configVersion: 13 } }));
      expect(await service.getDefaultConfigTemplate(13, 13)).toBeNull();
    });

    it('does not hold startup when the server never answers', async () => {
      vi.useFakeTimers();
      withEndpoint();
      httpMock.get.mockReturnValue(new Subject());
      const reading = service.getDefaultConfigTemplate(13, 13);
      await vi.advanceTimersByTimeAsync(5000);
      expect(await reading).toBeNull();
      vi.useRealTimers();
    });

    it('answers null before the server is discovered', async () => {
      expect(await service.getDefaultConfigTemplate(13, 13)).toBeNull();
      expect(httpMock.get).not.toHaveBeenCalled();
    });
  });

  it('removeItem resolves only after the queued delete request completes', async () => {
    const post$ = new Subject<unknown>();
    httpMock.post.mockReturnValue(post$);

    let resolved = false;
    const done = service.removeItem('user', 'race-config').then(() => { resolved = true; });

    // The request is dispatched synchronously through the patch queue...
    expect(httpMock.post).toHaveBeenCalledTimes(1);
    // ...but the promise must not resolve until the server responds.
    await Promise.resolve();
    expect(resolved).toBe(false);

    post$.next(null);
    post$.complete();
    await done;

    expect(resolved).toBe(true);
  });

  it('removeItem rejects on failure yet the patch queue keeps processing', async () => {
    httpMock.post
      .mockReturnValueOnce(throwError(() => ({ status: 500, message: 'boom' })))
      .mockReturnValueOnce(of(null));

    await expect(service.removeItem('user', 'first')).rejects.toBeTruthy();
    // A failed delete must not kill the sequential queue for later operations.
    await expect(service.removeItem('user', 'second')).resolves.toBeUndefined();
    expect(httpMock.post).toHaveBeenCalledTimes(2);
  });
});
