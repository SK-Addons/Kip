/**
 * Whether a configured Signal K path is a wildcard (`self.propulsion.*`): it observes every path
 * under its prefix rather than one path.
 *
 * @param path A path from a widget config.
 * @returns True for a path ending in `*`.
 *
 * @example
 * isWildcardPath('self.tanks.*'); // true
 */
export function isWildcardPath(path: string): boolean {
  return path.endsWith('*');
}
