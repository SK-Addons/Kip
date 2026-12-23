import type { IWidgetSvcConfig } from '../../core/interfaces/widgets-interface';

export const DEFAULT_CONFIG: IWidgetSvcConfig = {
  displayName: 'Switch Panel Label',
  showLabel: true,
  filterSelfPaths: true,
  // Each control uses a matching path entry by pathID. For Host2 we preserve existing shape.
  paths: [],
  color: 'contrast',
  zonesOnlyPaths: false,
  putEnable: true,
  multiChildCtrls: []
};
