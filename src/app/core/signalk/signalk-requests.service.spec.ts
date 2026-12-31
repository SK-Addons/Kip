import { TestBed } from '@angular/core/testing';
import { Subject } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ISignalKDeltaMessage } from '../interfaces/signalk-interfaces';
import { SignalKDeltaService } from './signalk-delta.service';
import { SignalkRequestsService, skRequest } from './signalk-requests.service';
import { ToastService } from '../ui/toast.service';

describe('SignalkRequestsService', () => {
  let service: SignalkRequestsService;
  let fromServer: Subject<ISignalKDeltaMessage>;
  let answers: skRequest[];
  const publishDelta = vi.fn();
  const error = vi.fn();
  const answer = (requestId: string | null, statusCode: number, message?: string) =>
    fromServer.next({ requestId, state: statusCode === 202 ? 'PENDING' : 'COMPLETED', statusCode, message } as ISignalKDeltaMessage);
  const shown = () => error.mock.calls.map(([text]) => text);

  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    fromServer = new Subject();
    TestBed.configureTestingModule({
      providers: [
        { provide: SignalKDeltaService, useValue: { subscribeRequestUpdates: () => fromServer, publishDelta } },
        { provide: ToastService, useValue: { error } }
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
      [403, undefined, 'Toggle Widget Lights: you are not allowed to send commands.'],
      [405, 'PUT not supported for lights.state', 'Toggle Widget Lights: PUT not supported for lights.state'],
      [405, undefined, 'Toggle Widget Lights: this command is not supported.'],
      [502, 'No answer from the device', 'Toggle Widget Lights: No answer from the device'],
      [418, undefined, 'Toggle Widget Lights: the command was refused.']
    ])('tells the user once that it was refused: %i %s', (statusCode, message, expected) => {
      answer(send(), statusCode, message);

      expect(shown()).toEqual([expect.stringContaining(expected)]);
      expect(answers).toHaveLength(1);
    });

    it('says nothing when it is accepted, at once or after some time', () => {
      answer(send(), 200);
      const slow = send();
      answer(slow, 202);
      answer(slow, 200);

      expect(error).not.toHaveBeenCalled();
    });

    it('tells a refusal that comes after some time', () => {
      const slow = send();
      answer(slow, 202);
      answer(slow, 502, 'No answer from the device');

      expect(shown()).toEqual(['Toggle Widget Lights: No answer from the device']);
    });
  });

  it('leaves the refusal of another command to who asked', () => {
    answer(service.putRequest('self.lights.state', true, 'widget-1'), 403);

    expect(error).not.toHaveBeenCalled();
    expect(answers).toEqual([expect.objectContaining({ statusCode: 403 })]);
  });

  it.each([
    [400, 'Bad value', 'Bad value'],
    [502, 'No answer', 'No answer'],
    [502, undefined, 'The command failed.'],
    [418, undefined, 'The command was refused.']
  ])('tells the user a refusal no caller handles: %i', (statusCode, message, expected) => {
    answer(service.putRequest('self.lights.state', true, 'widget-1'), statusCode, message);

    expect(shown()).toEqual([expected]);
  });

  it('keeps an answer to an unknown request out of the screen', () => {
    answer('someone-else', 400, 'Bad value');

    expect(error).not.toHaveBeenCalled();
    expect(console.error).toHaveBeenCalled();
  });
});
