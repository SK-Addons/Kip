import type { ITheme } from '../../core/services/app-service';
import { getColors } from '../../core/utils/themeColors.utils';

/** Colours of a panel control (switch panel, multi-state switch), from the KIP palette. */
export interface IControlColors {
  /** Full colour: active state. */
  color: string;
  /** Dim shade: control at rest. */
  dim: string;
  /** Text on the full colour, as in KIP: the card colour on 'contrast', the contrast colour otherwise. */
  onColor: string;
}

/** CSS colours for a control in the widget colour `color` (a KIP palette name). */
export function controlColors(color: string | undefined, theme: ITheme | null): IControlColors {
  const name = color ?? 'contrast';
  const palette = theme ? getColors(name, theme) : null;
  return {
    color: palette?.color ?? 'var(--kip-contrast-color)',
    dim: palette?.dim ?? 'var(--kip-contrast-dim-color)',
    onColor: name === 'contrast' ? 'var(--kip-widget-card-background-color)' : 'var(--kip-contrast-color)',
  };
}
