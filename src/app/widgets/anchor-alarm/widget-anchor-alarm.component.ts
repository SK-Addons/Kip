import { Component, inject, input } from '@angular/core';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { IWidgetSvcConfig } from '../../core/interfaces/widgets-interface';
import { ITheme } from '../../core/services/app-service';
import { EmbeddedPageDirective } from '../../widget-kit/embedded-page/embedded-page.directive';

@Component({
  selector: 'widget-anchor-alarm',
  templateUrl: './widget-anchor-alarm.component.html',
  styleUrls: ['./widget-anchor-alarm.component.scss'],
  imports: [EmbeddedPageDirective]
})
export class WidgetAnchorAlarmComponent {
  // Functional Host2 inputs
  public id = input.required<string>();
  public type = input.required<string>();
  public theme = input.required<ITheme>();

  private readonly _sanitizer = inject(DomSanitizer);

  // Static default config (legacy parity)
  public static readonly DEFAULT_CONFIG: IWidgetSvcConfig = {
  };

  protected widgetUrl: SafeResourceUrl | null = null;

  constructor() {
    const pluginUrl = new URL('/signalk-anchoralarm-plugin/', window.location.origin);
    this.widgetUrl = this.toSafeResourceUrl(pluginUrl);
  }

  private toSafeResourceUrl(url: URL): SafeResourceUrl | null {
    // Only allow same-origin URLs for iframe content.
    if (url.origin !== window.location.origin) return null;
    // Anchor alarm plugin is expected to live under this fixed path.
    if (!url.pathname.startsWith('/signalk-anchoralarm-plugin/')) return null;
    return this._sanitizer.bypassSecurityTrustResourceUrl(url.toString());
  }
}
