// The chart plugins add their options to Chart.js's types; main.ts imports them for the app. Here they let one spec
// compile by itself (`npm test -- --include <spec>`): the session's services lead to the chart widgets.
import type {} from '@aziham/chartjs-plugin-streaming';
import type {} from 'chartjs-plugin-annotation';
import { SESSION_SERVICES } from './app/core/session/session-providers';

/**
 * Given to every spec by the unit test builder (`providersFile` in angular.json): the session's services, in one
 * injector with the app's, so a spec injects them as any other service, and can replace them. That KIP keeps them
 * in the session is tested in `session-scope.service.spec.ts`.
 */
export default SESSION_SERVICES;
