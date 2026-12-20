import { inject, Service } from '@angular/core';
import type { AutopilotInfo, TackGybeDirection } from '@signalk/server-api';
import type { ISkHttpResult } from '../interfaces/signalk-http.interfaces';
import { SignalKV2ApiService } from './signalk-v2-api.service';

/** `GET vessels/self/autopilots`: autopilot devices by id, with their provider plugin. */
export type TAutopilotDevices = Record<string, { provider: string; isDefault: boolean }>;

const AUTOPILOTS = 'vessels/self/autopilots';
const COURSE = 'vessels/self/navigation/course';

/**
 * Client for the Signal K v2 Autopilot API (`/signalk/v2/api/vessels/self/autopilots/...`).
 *
 * Calls go through `SignalKV2ApiService`; every method returns the normalized result and never
 * throws, so a caller can show the provider's own message (`error.message`) on failure.
 *
 * Providers work in one of two ways, read from the device's `options`:
 * - modes: `options.modes` lists steering modes and a separate engaged state turns the pilot on
 *   (pypilot, Furuno, Garmin, emulator-v2);
 * - states as modes: `options.modes` is empty and each engaged state is a mode
 *   (`@signalk/signalk-autopilot`: Raymarine, B&G / Simrad / Navico).
 * `selectMode()` and `steeringModes()` hide that difference.
 */
@Service()
export class AutopilotApiClientService {
  private readonly v2 = inject(SignalKV2ApiService);

  /**
   * Lists the autopilot devices. The server answers `{}` when no provider plugin is running.
   *
   * @returns The devices by id; an empty object means no provider.
   */
  public listDevices(): Promise<ISkHttpResult<TAutopilotDevices>> {
    return this.v2.get<TAutopilotDevices>(AUTOPILOTS, { validate: (body): body is TAutopilotDevices => isPlainObject(body) });
  }

  /**
   * Reads a device's state, mode, target and options.
   *
   * @param id Device id, or `_default` for the server's default autopilot.
   * @returns The device information.
   */
  public async getInfo(id: string): Promise<ISkHttpResult<AutopilotInfo>> {
    const result = await this.v2.get<Partial<AutopilotInfo>>(device(id), { validate: (body): body is Partial<AutopilotInfo> => isPlainObject(body) });
    return result.ok ? { ...result, data: withOptionLists(result.data) } : result;
  }

  /** Engages the pilot in the provider's default way. */
  public engage(id: string): Promise<ISkHttpResult<unknown>> {
    return this.v2.post(device(id, 'engage'));
  }

  /** Disengages the pilot (standby). */
  public disengage(id: string): Promise<ISkHttpResult<unknown>> {
    return this.v2.post(device(id, 'disengage'));
  }

  /** Sets one of the provider's states (`options.states[].name`). */
  public setState(id: string, state: string): Promise<ISkHttpResult<unknown>> {
    return this.v2.put(device(id, 'state'), { body: { value: state } });
  }

  /** Sets one of the provider's modes (`options.modes`). */
  public setMode(id: string, mode: string): Promise<ISkHttpResult<unknown>> {
    return this.v2.put(device(id, 'mode'), { body: { value: mode } });
  }

  /** Sets the absolute target (heading or wind angle, per the mode), in degrees. */
  public setTarget(id: string, degrees: number): Promise<ISkHttpResult<unknown>> {
    return this.v2.put(device(id, 'target'), { body: { value: degrees, units: 'deg' } });
  }

  /** Moves the target by a number of degrees (negative to port). */
  public adjustTarget(id: string, degrees: number): Promise<ISkHttpResult<unknown>> {
    return this.v2.put(device(id, 'target/adjust'), { body: { value: degrees, units: 'deg' } });
  }

  /** Tacks to port or starboard. */
  public tack(id: string, direction: TackGybeDirection): Promise<ISkHttpResult<unknown>> {
    return this.v2.post(device(id, `tack/${direction}`));
  }

  /** Gybes to port or starboard. */
  public gybe(id: string, direction: TackGybeDirection): Promise<ISkHttpResult<unknown>> {
    return this.v2.post(device(id, `gybe/${direction}`));
  }

  /** Enters dodge mode. */
  public startDodge(id: string): Promise<ISkHttpResult<unknown>> {
    return this.v2.post(device(id, 'dodge'));
  }

  /** Steers off course by a number of degrees while in dodge mode. */
  public adjustDodge(id: string, degrees: number): Promise<ISkHttpResult<unknown>> {
    return this.v2.put(device(id, 'dodge'), { body: { value: degrees, units: 'deg' } });
  }

  /** Leaves dodge mode and returns to the course. */
  public stopDodge(id: string): Promise<ISkHttpResult<unknown>> {
    return this.v2.delete(device(id, 'dodge'));
  }

  /** Advances the active route to its next point (Course API, works with every autopilot provider). */
  public advanceWaypoint(): Promise<ISkHttpResult<unknown>> {
    return this.v2.put(`${COURSE}/activeRoute/nextPoint`, { body: { value: 1 } });
  }

  /**
   * Puts the pilot in a steering mode and engages it, the way its provider expects.
   *
   * - Mode from `options.modes`: set the mode; if the pilot is not engaged afterwards, set the provider's
   *   engaged state (`enabled`, `auto`…). Engaging with `POST engage` instead could change the mode:
   *   pypilot-newui goes to NAV when a route is active, Furuno goes to auto.
   * - Engaged state (providers without modes): set that state.
   *
   * @param id Device id.
   * @param mode A name from `steeringModes()`.
   * @returns The result of the last request sent.
   * @example await autopilot.selectMode('_default', 'wind');
   */
  public async selectMode(id: string, mode: string): Promise<ISkHttpResult<unknown>> {
    const info = await this.getInfo(id);
    if (!info.ok) {
      return info;
    }
    const { modes, states } = info.data.options;

    if (modes.includes(mode)) {
      const result = await this.setMode(id, mode);
      if (!result.ok || mode === 'standby') {
        return result;
      }
      const after = await this.getInfo(id);
      if (after.ok && after.data.engaged) {
        return result;
      }
      const engagedStates = states.filter(state => state.engaged);
      return engagedStates.length === 1 ? this.setState(id, engagedStates[0].name) : this.engage(id);
    }

    if (states.some(state => state.engaged && state.name === mode)) {
      return this.setState(id, mode);
    }

    return { ok: false, error: { reason: 'invalid', message: `The autopilot has no '${mode}' mode` } };
  }
}

/**
 * The steering modes a device offers: its modes, or its engaged states when it has no modes.
 *
 * @param info The device information from `getInfo()`.
 * @returns Mode names, in the provider's order.
 * @example steeringModes(raymarineInfo) // ['auto', 'wind', 'route']
 */
export function steeringModes(info: AutopilotInfo): string[] {
  const { modes, states } = info.options;
  return modes.length > 0 ? [...modes] : states.filter(state => state.engaged).map(state => state.name);
}

function device(id: string, action?: string): string {
  const base = `${AUTOPILOTS}/${encodeURIComponent(id)}`;
  return action ? `${base}/${action}` : base;
}

function isPlainObject(body: unknown): boolean {
  return !!body && typeof body === 'object' && !Array.isArray(body);
}

/** Fills missing option lists, so a provider that leaves one out still reads as "none". */
function withOptionLists(info: Partial<AutopilotInfo>): AutopilotInfo {
  const options = info.options;
  return {
    target: info.target ?? null,
    mode: info.mode ?? null,
    state: info.state ?? null,
    engaged: info.engaged === true,
    options: {
      modes: Array.isArray(options?.modes) ? options.modes : [],
      states: Array.isArray(options?.states) ? options.states : [],
      actions: Array.isArray(options?.actions) ? options.actions : []
    }
  };
}
