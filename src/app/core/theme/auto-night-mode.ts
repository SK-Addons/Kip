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
  const askToTurnOnSun = ({ plugin, pluginOn, sunOn }: Extract<TSunDataState, { status: 'to-turn-on' }>, stillWanted: () => boolean): Promise<boolean> => {
    let message: string;
    if (!pluginOn && !sunOn) {
      message = "To enable Automatic Night Mode, the Derived Data plugin must be enabled and the environment.sun path must be set to true. Do you wish to enable the plugin and activate the path?";
    } else if (!pluginOn) {
      message = "To enable Automatic Night Mode, the Derived Data plugin must be enabled. Do you wish to enable the plugin?";
    } else {
      message = "To enable Automatic Night Mode, the environment.sun path in the Derived Data plugin must be activated. Do you wish to activate the path?";
    }

    return new Promise<boolean>(resolve => {
      const promptRef = toast.show(message, 0, false, 'issue', 'Ok');
      promptRef.onAction().subscribe(() => {
        void turnOnSun(plugin, stillWanted).then(resolve);
      });
      promptRef.afterDismissed().subscribe(dismissal => {
        if (!dismissal.dismissedByAction) resolve(false);
      });
    });
  };

  const turnOnSun = async (plugin: ISignalkPlugin, stillWanted: () => boolean): Promise<boolean> => {
    const failure = await derivedData.turnOnSun(plugin);
    if (!stillWanted()) return false;
    if (failure !== null) {
      toast.show(`Failed to enable and configure Derived Data plugin: ${failure}`, 0, false, 'problem');
      return false;
    }
    toast.show('Automatic Night Mode dependency enabled and configured.', 3000, true, 'confirmation');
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
      toast.show(`Failed to validate Automatic Night Mode requirements: ${sun.message}`, 0, false, 'problem');
    } else if (isAdmin) {
      toast.show(
        'Automatic Night Mode requires the Signal K Derived Data plugin. This requirement is missing and must be installed manually by the user.',
        0,
        false,
        'problem'
      );
    } else {
      const [lacks, action] = sun.status === 'disabled' ? ['enabled', 'enable'] : ['installed', 'install'];
      toast.acknowledge(`Automatic Night Mode needs the Derived Data plugin, which is not ${lacks}. You are not an administrator: ask one to ${action} it.`);
    }
    return false;
  };
}
