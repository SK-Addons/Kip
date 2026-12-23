/**
 * Signal K Autopilot API Interface Definitions
 *
 * KIP's own autopilot types: the steering kinds the widget draws and the V1 (PUT) commands.
 * V2 types come from `@signalk/server-api` (see `AutopilotApiClientService`).
 *
 * @see https://signalk.org/specification/1.7.0/doc/groups/autopilot.html
 * @see https://github.com/SignalK/specification/blob/master/schemas/groups/autopilot.json
 */

export type TApMode = 'off-line' | 'auto' | 'compass' | 'gps' | 'route' | 'nav' | 'wind' | 'true wind' | 'standby';

// ========================================
// V1 API Interfaces (Legacy Plugin-based)
// ========================================

/**
 * V1 API command definition structure
 * Used with the signalk-autopilot plugin
 */
export interface IV1CommandDefinition {
  path: string;
  value: string | number;
}

/**
 * Map of V1 command names to their Signal K path definitions
 */
export type V1CommandsMap = Record<string, IV1CommandDefinition>;
