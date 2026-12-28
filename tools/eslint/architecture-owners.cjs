/**
 * KIP's protected mechanisms, and the only files that may use each one directly: `kip/architecture` (ESLint) refuses
 * them anywhere else in `src/app/`, specs aside. Adding an owner, or a way around the rule, changes the architecture:
 * it is the maintainer's decision.
 *
 * What an entry protects:
 * - `imports`: names of a module (its path, without the folders above `src/app/`), or the whole module without
 *   `names`. An `import type` is always allowed: it uses nothing.
 * - `globals`: globals of the browser, also through `window`, `globalThis` or `self`.
 * - `members`: methods, on any object. `reload` is only the page's: `on` names the object.
 * - `injected`: methods of a service, on what `inject()` or an injector's `get()` gave.
 *
 * `owners`: files, from `src/app/`.
 */
const SESSION_PROVIDERS = 'core/session/session-providers.ts';
const CONFIG_WRITER = 'core/config/config-writer.service.ts';

const PROTECTED = [
  // Configuration: ConfigService, then ConfigWriterService, then the storage.
  {
    imports: [{ module: 'core/config/config-writer.service' }],
    owners: ['core/config/config.service.ts', SESSION_PROVIDERS],
    message: 'Only ConfigService saves through the writer: change the configuration with ConfigService\'s methods.'
  },
  {
    imports: [{ module: 'core/config/config-targets' }],
    // The loader takes a timeout from it; the sign-in check reads a configuration before its session exists.
    owners: [CONFIG_WRITER, 'core/config/config-loader.ts', 'core/session/sign-in-check.service.ts'],
    message: 'Only ConfigWriterService opens the configuration storage: go through ConfigService.'
  },
  {
    imports: [{ module: 'core/config/application-data-api-client.service' }],
    owners: [CONFIG_WRITER, 'core/config/storage.service.ts', 'core/session/sign-in-check.service.ts', SESSION_PROVIDERS],
    message: 'Only the configuration storage uses applicationData: go through ConfigService.'
  },
  {
    imports: [{ module: 'core/config/storage.service' }],
    owners: ['kip-ui/pages/options/configurations/configurations-tab.component.ts', SESSION_PROVIDERS],
    message: 'StorageService only serves the Configurations tab: go through ConfigService.'
  },
  {
    injected: [{ service: 'ConfigService', methods: ['load'] }],
    owners: ['core/session/session-start.service.ts'],
    message: 'load() shows a configuration without saving it: use replaceDocument() or another method of ConfigService.'
  },
  {
    imports: [{ module: '@ngrx/signals', names: ['signalStore'] }],
    owners: ['core/config/config.service.ts'],
    message: 'KIP has one store, ConfigService: add a setting to it, or keep the state in signals of a service.'
  },
  // Browser storage: each key has one owner.
  {
    globals: ['localStorage', 'sessionStorage', 'indexedDB'],
    owners: [
      'core/config/config-targets.ts', 'core/config/local-config.service.ts',
      // Needed to open a session, so before ConfigService exists.
      'core/session/authentication.service.ts', 'core/session/sso-sign-in.service.ts'
    ],
    message: 'The user\'s configuration goes through ConfigService, this device\'s settings through LocalConfigService.'
  },
  // Session: one owner of its injector, no restart of the app.
  {
    imports: [{ module: '@angular/core', names: ['createEnvironmentInjector'] }],
    owners: ['core/session/session-scope.service.ts'],
    message: 'Only SessionScopeService creates the session\'s injector.'
  },
  {
    members: [{ name: 'reload', on: 'location' }],
    owners: ['core/platform/app-lifecycle.service.ts'],
    message: 'KIP follows its signals without reloading.'
  },
  {
    members: [{ name: 'reloadApp' }],
    owners: ['core/session/session-scope.service.ts'],
    message: 'KIP follows its signals without reloading: reloadApp() is the last resort of SessionScopeService.'
  },
  {
    members: [{ name: 'requestDeviceAccess' }, { name: 'followDeviceAccessRequest' }],
    owners: ['core/session/device-access.service.ts'],
    message: 'Every device access request goes through DeviceAccessService.'
  },
  // Requests: through the clients.
  {
    imports: [{ module: '@angular/common/http', names: ['HttpClient'] }],
    owners: [
      'core/config/application-data-api-client.service.ts', 'core/history/kip-series-api-client.service.ts',
      'core/plugin/plugin-config-client.service.ts', 'core/session/authentication.service.ts', 'core/session/sign-in-check.service.ts',
      'core/signalk/signalk-connection.service.ts', 'core/signalk/signalk-http-request.util.ts', 'core/signalk/signalk-v2-api.service.ts'
    ],
    message: 'Call the server through SignalKV2ApiService or the API\'s client.'
  },
  {
    imports: [{ module: '@angular/common/http', names: ['httpResource'] }],
    globals: ['fetch', 'XMLHttpRequest'],
    // They load KIP's own files, or test the internet access.
    owners: [
      'core/platform/sound.service.ts', 'core/signalk/internet-reachability.service.ts', 'kip-ui/dashboard/select-icon/select-icon.component.ts',
      'kip-ui/pages/app-help/app-help.component.ts', 'widgets/ais-radar/ais-icon-registry.ts'
    ],
    message: 'Call the server through SignalKV2ApiService or the API\'s client.'
  }
];

module.exports = { PROTECTED, SESSION_PROVIDERS };
