import { TestBed } from '@angular/core/testing';
import { Subject } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ISignalKDeltaMessage } from '../interfaces/signalk-interfaces';
import { SignalKDeltaService } from './signalk-delta.service';
import { SignalkRequestsService, skRequest } from './signalk-requests.service';
import { ToastService } from './toast.service';
import { AuthenticationService } from '../session/authentication.service';
import { signal } from '@angular/core';
import { sessionOf } from '../../../test-helpers/session.test-helper';

describe('SignalkRequestsService', () => {
  let service: SignalkRequestsService;
  let fromServer: Subject<ISignalKDeltaMessage>;
  let socketClosed: Subject<CloseEvent>;
  let dismissed: Subject<void>;
  let answers: skRequest[];
  const publishDelta = vi.fn();
  const show = vi.fn();
  const setDeviceAccessToken = vi.fn();
  const answer = (requestId: string | null, statusCode: number, message?: string) =>
    fromServer.next({ requestId, state: statusCode === 202 ? 'PENDING' : 'COMPLETED', statusCode, message } as ISignalKDeltaMessage);
  const shown = () => show.mock.calls.map(([text]) => text);

  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    fromServer = new Subject();
    socketClosed = new Subject();
    show.mockImplementation(() => {
      dismissed = new Subject();
      return { afterDismissed: () => dismissed };
    });
    TestBed.configureTestingModule({
      providers: [
        { provide: SignalKDeltaService, useValue: { subscribeRequestUpdates: () => fromServer, publishDelta, socketWSCloseEvent$: socketClosed } },
        { provide: ToastService, useValue: { show } },
        { provide: AuthenticationService, useValue: { setDeviceAccessToken, session: signal(sessionOf('anonymous')) } }
      ]
    });
    service = TestBed.inject(SignalkRequestsService);
    answers = [];
    service.subscribeRequest().subscribe(request => answers.push(request));
  });

  it('sends a command, and gives its answer to who asked', () => {
    const requestId = service.putRequest('self.lights.state', true, 'widget-1');
    expect(publishDelta).toHaveBeenCalledExactlyOnceWith({ context: 'vessels.self', requestId, put: { path: 'lights.state', value: true } });

    answer(requestId, 200);
    expect(answers).toEqual([expect.objectContaining({ requestId, widgetUUID: 'widget-1', statusCode: 200 })]);
  });

  describe('a command of the user', () => {
    const send = () => service.putRequest('self.lights.state', true, 'widget-1', 'Toggle Widget Lights');

    it.each([
      [400, 'Bad value', 'Toggle Widget Lights: Bad value'],
      [403, undefined, 'Toggle Widget Lights: 403 - DENIED'],
      [405, 'PUT not supported for lights.state', 'Toggle Widget Lights: PUT not supported for lights.state'],
      [405, undefined, 'Toggle Widget Lights: 405 - The server does not support the request.'],
      [502, 'No answer from the device', 'Toggle Widget Lights: No answer from the device'],
      [418, undefined, 'Toggle Widget Lights: 418 - Unknown status']
    ])('tells the user once that it was refused: %i %s', (statusCode, message, expected) => {
      answer(send(), statusCode, message);

      expect(shown()).toEqual([expect.stringContaining(expected)]);
      expect(show).toHaveBeenCalledWith(expect.any(String), 0, false, 'problem');
      expect(answers).toHaveLength(1);
    });

    it('says nothing when it is accepted, at once or after some time', () => {
      answer(send(), 200);
      const slow = send();
      answer(slow, 202);
      answer(slow, 200);

      expect(show).not.toHaveBeenCalled();
    });

    it('tells a refusal that comes after some time', () => {
      const slow = send();
      answer(slow, 202);
      answer(slow, 502, 'No answer from the device');

      expect(shown()).toEqual(['Toggle Widget Lights: No answer from the device']);
    });

    it('does not show again a refusal that is on the screen, until it is closed', () => {
      answer(send(), 405);
      answer(send(), 405);
      expect(show).toHaveBeenCalledTimes(1);

      dismissed.next();
      answer(send(), 405);
      expect(show).toHaveBeenCalledTimes(2);
    });
  });

  it('leaves the refusal of another command to who asked', () => {
    answer(service.putRequest('self.lights.state', true, 'widget-1'), 403);

    expect(show).not.toHaveBeenCalled();
    expect(answers).toEqual([expect.objectContaining({ statusCode: 403 })]);
  });

  describe('device access request', () => {
    it('waits for the approval, then hands the token to the session', () => {
      const requestId = service.requestDeviceAccessToken();
      expect(service.deviceAccessPending()).toBe(true);

      fromServer.next({ requestId, state: 'COMPLETED', statusCode: 200, accessRequest: { permission: 'APPROVED', token: 'h.e30.s' } } as ISignalKDeltaMessage);

      expect(service.deviceAccessPending()).toBe(false);
      expect(setDeviceAccessToken).toHaveBeenCalledWith('h.e30.s');
    });

    it('E7 says so when the administrator denies the request, and keeps no token', () => {
      const requestId = service.requestDeviceAccessToken();

      fromServer.next({ requestId, state: 'COMPLETED', statusCode: 200, accessRequest: { permission: 'DENIED' } } as ISignalKDeltaMessage);

      expect(service.deviceAccessPending()).toBe(false);
      expect(setDeviceAccessToken).not.toHaveBeenCalled();
      expect(show).toHaveBeenCalledWith(expect.any(String), expect.any(Number), false, 'issue');
    });

    it('D3 names no permission: the approver chooses the display\'s access', () => {
      service.requestDeviceAccessToken();
      const sent = publishDelta.mock.calls.at(-1)?.[0] as { accessRequest: Record<string, unknown> };
      expect(sent.accessRequest).not.toHaveProperty('permissions');
      expect(sent.accessRequest).toHaveProperty('clientId');
    });

    it('E8 stops waiting when the socket that sent the request closes', () => {
      service.requestDeviceAccessToken();
      socketClosed.next(new CloseEvent('close'));

      expect(service.deviceAccessPending()).toBe(false);
      expect(shown().some(text => text.includes('Request it again'))).toBe(true);
    });
  });
});
