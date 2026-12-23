import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { UserActivationService } from './user-activation.service';

describe('UserActivationService', () => {
  let service: UserActivationService;
  let activations: number;

  const touch = () => document.body.dispatchEvent(new Event('pointerup', { bubbles: true }));
  const press = (key: string) => document.body.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));

  beforeEach(() => {
    service = TestBed.inject(UserActivationService);
    activations = 0;
    service.activated$.subscribe(() => activations++);
  });

  it('keeps one entry per need, and drops it when it no longer waits', () => {
    service.request('screen');
    service.request('sound');
    service.request('screen');
    expect(service.waiting()).toEqual(['screen', 'sound']);

    service.cancel('screen');
    expect(service.waiting()).toEqual(['sound']);
  });

  it('tells the services to try again at the next touch, once', () => {
    service.request('screen');
    service.request('sound');

    touch();
    touch();

    expect(activations).toBe(1);
    expect(service.waiting()).toEqual([]);
    expect(service.hasBeenActive()).toBe(true);
  });

  it('counts a key press, but not Escape', () => {
    service.request('sound');

    press('Escape');
    expect(activations).toBe(0);

    press('Enter');
    expect(activations).toBe(1);
  });

  it('tells the services at the first touch, then says nothing at a touch when nothing waits', () => {
    touch();
    expect(activations).toBe(1);
    expect(service.hasBeenActive()).toBe(true);

    touch();
    expect(activations).toBe(1);
  });

  it('lets a service that still fails ask again', () => {
    service.activated$.subscribe(() => service.request('screen'));
    service.request('screen');

    touch();

    expect(service.waiting()).toEqual(['screen']);
  });

  describe('in a browser that says which events it counts', () => {
    let browserCounts: boolean;

    beforeEach(() => {
      browserCounts = false;
      Object.defineProperty(navigator, 'userActivation', {
        configurable: true,
        get: () => ({ isActive: browserCounts, hasBeenActive: browserCounts })
      });
    });

    afterEach(() => {
      delete (navigator as { userActivation?: unknown }).userActivation;
    });

    it('waits on after a touch that the browser does not count, such as a drag on an iPhone', () => {
      service.request('sound');

      touch();

      expect(activations).toBe(0);
      expect(service.waiting()).toEqual(['sound']);
      expect(service.hasBeenActive()).toBe(false);
    });

    it('serves the first event of a touch that the browser counts, once', () => {
      service.request('sound');
      touch();

      browserCounts = true;
      document.body.dispatchEvent(new Event('touchend', { bubbles: true }));
      document.body.dispatchEvent(new Event('click', { bubbles: true }));

      expect(activations).toBe(1);
      expect(service.waiting()).toEqual([]);
    });
  });

  it('stops listening when it goes', () => {
    service.request('sound');
    TestBed.resetTestingModule();

    touch();

    expect(activations).toBe(0);
  });
});
