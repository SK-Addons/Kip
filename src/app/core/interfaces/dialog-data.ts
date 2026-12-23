import { ComponentType } from "@angular/cdk/portal";

export interface DialogComponentData {
  title: string;
  component: string;
  iconHref?: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  componentType?: ComponentType<any> | null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  payload?: any;
}

export interface DialogDashboardPageEditorData {
  title: string;
  name: string;
  icon?: string;
  confirmBtnText?: string;
  cancelBtnText: string;
  collapseSplitShell?: boolean;
}
