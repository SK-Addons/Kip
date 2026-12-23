import { Dashboard } from '../app/core/dashboard/dashboard.service';

export const DefaultDashboard: Dashboard[] = [
    {
  id: '',
      name: 'Dashboard 1',
      icon: 'dashboard-dashboard',
      configuration: [
        {
          "w": 24,
          "h": 24,
          "id": "d1d58e6f-f8b4-4a72-9597-7f92aa6776fc",
          "component": "widget-host2",
          "props": {
            "widgetProperties": {
              "type": "widget-tutorial",
              "uuid": "d1d58e6f-f8b4-4a72-9597-7f92aa6776fc"
            }
          },
          "x": 0,
          "y": 0
        }
      ],
      collapseSplitShell: false
    }
  ];
