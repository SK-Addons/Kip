import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SignalKSubscriptionService } from './signalk-subscription.service';
import { LocalConfigService } from '../config/local-config.service';
import { ConnectionStateMachine } from './connection-state-machine.service';

describe('SignalKSubscriptionService', () => {
  const unsubscribeRemoteSources = signal(false);
  const startWebSocketConnection = vi.fn();
  let service: SignalKSubscriptionService;

  beforeEach(() => {
    unsubscribeRemoteSources.set(false);
    startWebSocketConnection.mockClear();
    TestBed.configureTestingModule({
      providers: [
        { provide: LocalConfigService, useValue: { unsubscribeRemoteSources } },
        { provide: ConnectionStateMachine, useValue: { startWebSocketConnection } }
      ]
    });
    service = TestBed.inject(SignalKSubscriptionService);
    TestBed.tick();
  });

  it('subscribes to every context by default, and opens nothing again at start', () => {
    expect(service.subscription()).toBe('all');
    expect(startWebSocketConnection).not.toHaveBeenCalled();
  });

  it('D19 follows the choice at once: this vessel only, then every context, opening the WebSocket again each time', () => {
    unsubscribeRemoteSources.set(true);
    TestBed.tick();
    expect(service.subscription()).toBe('self');
    expect(startWebSocketConnection).toHaveBeenCalledTimes(1);

    unsubscribeRemoteSources.set(false);
    TestBed.tick();
    expect(service.subscription()).toBe('all');
    expect(startWebSocketConnection).toHaveBeenCalledTimes(2);
  });
});
