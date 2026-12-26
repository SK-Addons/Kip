/**
 * The names of paths shown side by side, each its last part with a capital. Where two end the same way, each takes as
 * many parts before it as it needs to be told apart, as they are written ("house.voltage", "start.voltage").
 *
 * @param paths The paths, in their order.
 * @returns A name for each path, in the same order.
 * @example pathNames(['self.environment.depth.belowKeel']) // ['BelowKeel']
 * @example pathNames(['self.electrical.batteries.house.voltage', 'self.electrical.batteries.start.voltage']) // ['house.voltage', 'start.voltage']
 */
export function pathNames(paths: readonly string[]): string[] {
  const parts = paths.map(path => path.split('.'));
  return parts.map((own, index) => {
    const others = parts.filter((_, other) => other !== index);
    let count = 1;
    while (count < own.length && others.some(other => endsAlike(own, other, count))) count++;
    return count === 1 ? capitalized(own[own.length - 1]) : own.slice(-count).join('.');
  });
}

function endsAlike(one: readonly string[], other: readonly string[], count: number): boolean {
  return one.slice(-count).join('.') === other.slice(-count).join('.');
}

function capitalized(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
