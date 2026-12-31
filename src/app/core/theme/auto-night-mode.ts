import { inject } from '@angular/core';
import { ThemeService } from './theme.service';
import { ToastService } from '../ui/toast.service';
import { AuthenticationService } from '../session/authentication.service';
import { DerivedDataService, type TSunDataState } from '../plugin/derived-data.service';
import type { ISignalkPlugin } from '../plugin/plugin-config-client.service';

/**
 * Checks that Follow the sun can work before it is turned on: sun data must reach KIP. When it does not, KIP looks at
 * the Signal K Derived Data plugin and its sun option: an administrator is offered to turn on what is missing; anyone
 * else is told what to ask an administrator. Call it in an injection context; the check it returns runs each time the
 * user turns Follow the sun on.
 *
 * @returns The check: it resolves to true once sun data can arrive. `stillWanted` says whether the user still wants
 * it: turned off meanwhile, the check stops and resolves to false.
 * @example
 * private readonly checkAutoNightMode = autoNightModeCheck();
 * if (await this.checkAutoNightMode(() => this.wanted())) config.setSettings({ autoNightMode: true });
 */
export function autoNightModeCheck(): (stillWanted: () => boolean) => Promise<boolean> {
  const theme = inject(ThemeService);
  const toast = inject(ToastService);
  const auth = inject(AuthenticationService);
  const derivedData = inject(DerivedDataService);

  /** Asks to turn on what the plugin lacks. Resolves to true once it is on. */
  const askToTurnOnSun = async ({ plugin, pluginOn, sunOn }: Extract<TSunDataState, { status: 'to-turn-on' }>, stillWanted: () => boolean): Promise<boolean> => {
    let message: string;
    if (!pluginOn && !sunOn) {
      message = 'Automatic Night Mode needs the Derived Data plugin and its sun data. Turn them on?';
    } else if (!pluginOn) {
      message = 'Automatic Night Mode needs the Derived Data plugin. Turn it on?';
    } else {
      message = 'Automatic Night Mode needs the sun data of the Derived Data plugin. Turn it on?';
    }

    return await toast.ask(message, 'OK') && turnOnSun(plugin, stillWanted);
  };

  const turnOnSun = async (plugin: ISignalkPlugin, stillWanted: () => boolean): Promise<boolean> => {
    const failure = await derivedData.turnOnSun(plugin);
    if (!stillWanted()) return false;
    if (failure !== null) {
      console.error('[Auto Night Mode] The Derived Data plugin was not turned on', failure);
      toast.error('The Derived Data plugin could not be turned on. Check it on the server.');
      return false;
    }
    toast.completed('The Derived Data plugin is on.');
    return true;
  };

  return async stillWanted => {
    // Sun data already arrives (from Derived Data or another source): nothing to check.
    if (theme.hasDayNightSource()) return true;
    const isAdmin = auth.isAdmin();
    const sun = await derivedData.checkSun();
    if (!stillWanted()) return false;

    if (sun.status === 'ready') return true;
    if (sun.status === 'to-turn-on') return askToTurnOnSun(sun, stillWanted);
    if (sun.status === 'failed') {
      console.error('[Auto Night Mode] The Derived Data plugin could not be checked', sun.message);
      toast.error('Automatic Night Mode could not be checked. Try again.');
    } else if (isAdmin) {
      toast.error('Automatic Night Mode needs the Derived Data plugin. Install it on the server.');
    } else {
      toast.error(`Automatic Night Mode needs the Derived Data plugin. Ask an administrator to ${sun.status === 'disabled' ? 'turn it on' : 'install it'}.`);
    }
    return false;
  };
}
