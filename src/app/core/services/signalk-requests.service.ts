import { Injectable, computed, inject, signal } from '@angular/core';
import { Observable , Subject } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { SettingsService } from './settings.service';
import { ISignalKDeltaMessage } from '../interfaces/signalk-interfaces';
import { SignalKDeltaService } from './signalk-delta.service';
import { AuthenticationService, DEVICE_ACCESS_DESCRIPTION } from '../session/authentication.service';
import { UUID } from '../utils/uuid.util'
import { ToastService } from './toast.service';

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

@Injectable({
  providedIn: 'root'
})
export class SignalkRequestsService {
  private signalKDeltaService = inject(SignalKDeltaService);
  private settings = inject(SettingsService);
  private toast = inject(ToastService);
  private auth = inject(AuthenticationService);


  private requestStatus$ = new Subject<skRequest>(); // public Observable passing message post processing
  private requests: skRequest[] = []; // Private array of all requests.
  /** The refusal on the screen. A button that is held repeats its command, and would show it again each time. */
  private shownRefusal: string | null = null;
  private readonly deviceAccessRequestId = signal<string | null>(null);
  /** A device access request waits for the server administrator's approval. */
  public readonly deviceAccessPending = computed(() => this.deviceAccessRequestId() !== null);

  constructor() {
      // Observer to get all signalk-delta messages of type request type.
      this.signalKDeltaService.subscribeRequestUpdates()
        .pipe(takeUntilDestroyed())
        .subscribe(requestMessage => { this.updateRequest(requestMessage); });

      // The server answers an access request only on the socket that sent it: once that socket
      // closes, the answer is lost, so the request has to be made again.
      this.signalKDeltaService.socketWSCloseEvent$
        .pipe(takeUntilDestroyed())
        .subscribe(() => {
          if (!this.deviceAccessRequestId()) return;
          this.cancelDeviceAccessRequest();
          this.toast.show('The connection to the server was lost before the device access request was answered. Request it again.', 0, false, 'issue');
        });
    }

  /**
   * Asks the server for a device access token, for a display without a user. The request names no
   * permission: the administrator chooses the display's access when approving it in the Signal K Admin
   * UI, and can change it later. The token then arrives on the WebSocket and `AuthenticationService`
   * keeps it.
   *
   * @returns The request id.
   * @example requests.requestDeviceAccessToken();
   */
  public requestDeviceAccessToken(): string {
    const requestId = UUID.create();
    const deviceTokenRequest = {
      requestId: requestId,
      accessRequest: {
        clientId: this.settings.KipUUID,
        description: DEVICE_ACCESS_DESCRIPTION
      }
    }

    console.log("[Request Service] Requesting Device Authorization Token");
    this.signalKDeltaService.publishDelta(deviceTokenRequest);

    const request: skRequest = {
      requestId: requestId,
      state: null,
      statusCode: null
    }

    this.requests.push(request);
    this.deviceAccessRequestId.set(requestId);
    return requestId;
  }

  /**
   * Stops waiting for the device access request. The server keeps it until the administrator
   * answers; KIP ignores the answer.
   *
   * @example requests.cancelDeviceAccessRequest();
   */
  public cancelDeviceAccessRequest(): void {
    this.requests = this.requests.filter(request => request.requestId !== this.deviceAccessRequestId());
    this.deviceAccessRequestId.set(null);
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

  /**
   * Handles request updates, issue display and logging.
   *
   * @param delta Signal K Delta message
   */
  private updateRequest(delta: ISignalKDeltaMessage) {
    const index = this.requests.findIndex(r => r.requestId == delta.requestId);
    if (index > -1) {  // exists in local array
      this.requests[index].state = delta.state ?? null;
      this.requests[index].statusCode = delta.statusCode ?? null;
      this.requests[index].message = delta.message;

      if (typeof delta.statusCode !== 'number') {
        this.toast.show('Unknown Request Status Code received: undefined', 0, false, 'problem');
        console.error('[Request Service] Unknown Request Status Code received: undefined');
        this.requestStatus$.next(this.requests[index]);
        this.requests.splice(index, 1);
        return;
      }

      const currentStatusCode = deltaStatusCodes[delta.statusCode];
      const { errorLabel } = this.requests[index];
      if (errorLabel && delta.statusCode !== 200 && delta.statusCode !== 202) {
        this.showRefusal(`${errorLabel}: ${delta.message || `${delta.statusCode} - ${currentStatusCode ?? 'Unknown status'}`}`);
      }

      if ((typeof currentStatusCode != 'undefined') && (this.requests[index].statusCode == 200 || this.requests[index].statusCode == 202 || this.requests[index].statusCode == 400 || this.requests[index].statusCode == 401 || this.requests[index].statusCode == 403 || this.requests[index].statusCode == 405)) {
        this.requests[index].statusCodeDescription = currentStatusCode;

        if (this.requests[index].statusCode == 202) {
          console.log("[Request Service] Async 202 response received");
          return;
        }

        if (this.requests[index].statusCode == 400) {
          if (!errorLabel) this.toast.show(this.requests[index].message ?? 'Status Code 400 with missing return message received', 0, false, 'problem');
          console.log("[Request Service] " + this.requests[index].message );
        }

        if (this.requests[index].statusCode == 403) {
          console.warn("[Request Service] Status Code: " + this.requests[index].statusCode + " - " + this.requests[index].statusCodeDescription);
        }

        if (this.requests[index].statusCode == 405) {
          console.error("[Request Service] Status Code: " + this.requests[index].statusCode + " - " + this.requests[index].message);
        }

        if (delta.requestId === this.deviceAccessRequestId()) {
          this.deviceAccessRequestId.set(null);
        }
        if ((delta.accessRequest !== undefined) && (delta.accessRequest.token !== undefined)) {
          this.toast.show(delta.accessRequest.permission + ": Device Access Token received from server.", 5000, false, 'confirmation');
          console.log(`[Request Service] ${delta.accessRequest.permission}: Device Access Token received`);
          this.auth.setDeviceAccessToken(delta.accessRequest.token);
        } else if (delta.accessRequest?.permission === 'DENIED') {
          this.toast.show('The server administrator denied the device access request.', 5000, false, 'issue');
        }

      } else {
        const statusCode = this.requests[index].statusCode;
        const statusText = typeof statusCode === 'number' ? (deltaStatusCodes[statusCode] ?? 'Unknown status') : 'Unknown status';
        if (!errorLabel) this.toast.show("Unknown Request Status Code received: " + statusCode + " - " + statusText + " - " + this.requests[index].message, 0, false, 'problem');
        console.error("[Request Service] Unknown Request Status Code received: " + statusCode + " - " + statusText + " - " + this.requests[index].message);
      }
      try {
        this.requestStatus$.next(this.requests[index]);    // dispatched results
        this.requests.splice(index, 1);                 // cleanup array
      } catch (err) {
        this.requestStatus$.error(err);
        console.error("[Request Service] " + err);
        this.requests = []; // flush array to clean values that will become stale post error
      }
    } else {
      this.toast.show("A request message that contains an unknown Request ID was received. Request Delta:\n" + JSON.stringify(delta), 0, false, 'issue');
      console.error("[Request Service] A Request message that contains an unknown Request ID was received. from delta:\n" + JSON.stringify(delta))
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
