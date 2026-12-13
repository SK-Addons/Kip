/** Labels of the Bulk / Absorption / Float strip, in step order (see chargeStageStep). */
export const CHARGE_STAGES = ['Bulk', 'Absorption', 'Float'] as const;

/**
 * Step of a charging stage on the Bulk / Absorption / Float strip, from the stage or mode text a
 * charger or solar controller sends. Names vary between devices ('Bulk', 'boost', 'Absorption',
 * 'acceptance', 'floating', 'Equalization'...), so parts of the name are matched, after trimming
 * and lower-casing. Stages after float (storage, equalize) sit past the end (3), so every step
 * shows as done. Anything else (off, fault, inverting...) has no step (-1).
 */
export function chargeStageStep(stageText: string | null | undefined): number {
  const text = (stageText ?? '').trim().toLowerCase();
  if (!text) return -1;
  if (/bulk|boost/.test(text)) return 0;
  if (/absorp|accept|overcharge/.test(text)) return 1;
  if (/float/.test(text)) return 2;
  if (/storage|equali[sz]/.test(text)) return 3;
  return -1;
}

/** Stage or mode text as shown: trimmed, first letter capitalised ('float' -> 'Float'); '' when none. */
export function chargeStageLabel(stageText: string | null | undefined): string {
  const text = (stageText ?? '').trim();
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : '';
}
