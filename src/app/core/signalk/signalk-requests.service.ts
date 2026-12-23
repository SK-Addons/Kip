import { inject, Service } from '@angular/core';
import { Observable , Subject } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { ISignalKDeltaMessage } from '../interfaces/signalk-interfaces';
import { SignalKDeltaService } from './signalk-delta.service';
import { UUID } from '../utils/uuid.util'
import { ToastService } from '../ui/toast.service';

const deltaStatusCodes: Record<number, string> = {
  200: "The request was successfully.",
  202: "Request accepted and pending completion.",
  400: "Something is wrong with the client's request.",
  401: "Login failed. Your User ID or Password is incorrect.",
  403: "DENIED: Authorization with R/W or Admin permission level is required to send commands. Sign in with such a user in Settings › Connectivity.",
  405: "The server does not support the request.",
  500: "The request failed.",
  502: "Something went wrong carrying out the request on the server.",
  504: "Timeout on the server side trying to carry out the request."
}
/** Refusals told by the caller, for a command sent without `errorLabel`. */
const LEFT_TO_CALLER = [401, 403, 405];

export interface skRequest {
  requestId: string;
  state: string | null;
  statusCode: number | null;
  statusCodeDescription?: string;
  widgetUUID?: string;
  message?: string;
  /** Start of the message shown to the user when the server refuses the command. */
  errorLabel?: string;
}

@Service({ autoProvided: false })
export class SignalkRequestsService {
  private signalKDeltaService = inject(SignalKDeltaService);
  private toast = inject(ToastService);


  private requestStatus$ = new Subject<skRequest>(); // public Observable passing message post processing
  private requests: skRequest[] = []; // Private array of all requests.
  /** The refusal on the screen. A button that is held repeats its command, and would show it again each time. */
  private shownRefusal: string | null = null;

  constructor() {
      // Observer to get all signalk-delta messages of type request type.
      this.signalKDeltaService.subscribeRequestUpdates()
        .pipe(takeUntilDestroyed())
        .subscribe(requestMessage => { this.updateRequest(requestMessage); });
    }

  /**
   * Sends a async PUT request to the Signal K server and returns a requestId for tracking.
   *
   * @param path - The Signal K full path to write to. Must be a non-empty string. If
   * the path starts with 'self.', it will be removed automatically.
   * @param value - The value to be sent. Can be any type, but must not be undefined.
   * @param widgetUUID - (Optional) The widget's UUID. Used for filtering responses
   * specific to the requesting widget.
   * @param errorLabel - (Optional) For a command of the user: what they used, such as the name of the widget. If the
   * server refuses the command, a message that starts with it tells why. Without it, the caller handles the answer.
   * @returns The Signal K server generated request tracking number
   * for this PUT.
   *
   * Returns null and logs an error if the server did not accept the request or if
   * the path is missing/empty or the value is undefined.
   *
   * @example
   *   const reqId = putRequest('navigation.lights', true, this.id(), 'Toggle Widget Lights');
   *   if (reqId) { ... }
   */
  public putRequest(path: string, value: unknown, widgetUUID: string, errorLabel?: string): string | null {
    if (typeof value === 'undefined') {
      console.error("[Request Service] Undefined value for PUT request");
      return null;
    }
    if (!path) {
      console.error("[Request Service] Path is required for PUT request");
      return null;
    }
    const requestId = UUID.create();
    const noSelfPath = path.replace(/^(self\.)/,""); //no self in path...
    const selfContext = "vessels.self";    // hard coded context. Could be dynamic at some point
    const message = {
      "context": selfContext,
      "requestId": requestId,
      "put": {
        "path": noSelfPath,
        "value": value,
      }
    }
    this.signalKDeltaService.publishDelta(message); //send request

    const request: skRequest = {
      requestId: requestId,
      state: null,
      statusCode: null,
      widgetUUID: widgetUUID,
      errorLabel
    };

    this.requests.push(request); // save to private array pending response with widgetUUID so we can filter response from subscriber
    return requestId; // return the ID to the Subscriber, if tracking of individual request is required
  }

  /** Takes the server's answer to a command: tells the user a refusal nobody else tells, then gives it to who asked. */
  private updateRequest(delta: ISignalKDeltaMessage): void {
    const request = this.requests.find(({ requestId }) => requestId === delta.requestId);
    if (!request) {
      const text = `A request message that contains an unknown Request ID was received. Request Delta:\n${JSON.stringify(delta)}`;
      this.toast.show(text, 0, false, 'issue');
      console.error(`[Request Service] ${text}`);
      return;
    }

    const { statusCode, message } = delta;
    const description = deltaStatusCodes[statusCode ?? 0];
    request.state = delta.state ?? null;
    request.statusCode = statusCode ?? null;
    request.statusCodeDescription = description;
    request.message = message;
    // Accepted: its answer comes later.
    if (statusCode === 202) return;

    if (statusCode !== 200) {
      console.warn(`[Request Service] Command refused: ${statusCode} - ${message ?? description}`);
      this.tellRefusal(request);
    }
    this.requests = this.requests.filter(other => other !== request);
    this.requestStatus$.next(request);
  }

  private tellRefusal({ statusCode, statusCodeDescription, message, errorLabel }: skRequest): void {
    const status = `${statusCode} - ${statusCodeDescription ?? 'Unknown status'}`;
    if (statusCode === null) {
      this.toast.show('Unknown Request Status Code received: undefined', 0, false, 'problem');
    } else if (errorLabel) {
      this.showRefusal(`${errorLabel}: ${message || status}`);
    } else if (statusCode === 400) {
      this.toast.show(message ?? 'Status Code 400 with missing return message received', 0, false, 'problem');
    } else if (!LEFT_TO_CALLER.includes(statusCode)) {
      this.toast.show(`Unknown Request Status Code received: ${status} - ${message}`, 0, false, 'problem');
    }
  }

  private showRefusal(text: string): void {
    if (text === this.shownRefusal) return;
    this.shownRefusal = text;
    this.toast.show(text, 0, false, 'problem').afterDismissed().subscribe(() => {
      if (this.shownRefusal === text) this.shownRefusal = null;
    });
  }

  /**
   * Subscribe to Signal K request response. This allows you to inspect server
   * response information such as State, Status Codes and such for further processing
   * logic. Subscription object should be used for the Return :)
   *
   * @return Observable of type skRequest.
   */
  public subscribeRequest(): Observable<skRequest> {
    return this.requestStatus$.asObservable();
  }
}
