import { Component, effect, inject, signal, input } from '@angular/core';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { widgetConfig } from '../../widget-kit/runtime/widget-runtime.directive';
import { ITheme } from '../../core/theme/theme.service';
import { EmbeddedPageDirective } from '../../widget-kit/embedded-page/embedded-page.directive';
import { DEFAULT_CONFIG } from './widget-iframe.config';

@Component({
  selector: 'widget-iframe',
  templateUrl: './widget-iframe.component.html',
  styleUrls: ['./widget-iframe.component.scss'],
  imports: [EmbeddedPageDirective]
})
export class WidgetIframeComponent {
  // Functional Host2 inputs
  public id = input.required<string>();
  public type = input.required<string>();
  public theme = input.required<ITheme>();

  // Runtime directive (config merge done by container)
  protected readonly config = widgetConfig(DEFAULT_CONFIG);
  private readonly _sanitizer = inject(DomSanitizer);

  protected widgetUrl = signal<SafeResourceUrl | null>(null);

  constructor() {
    // Effect to resolve URL when config changes
    effect(() => {
      const url = this.config().widgetUrl;
      this.widgetUrl.set(this.resolveUrl(url));
    });
  }

  private isValidProtocol(url: string): boolean {
    try {
      const parsedUrl = new URL(url);
      return parsedUrl.protocol === 'http:' || parsedUrl.protocol === 'https:';
    } catch (e) {
      console.warn(`[Embed Widget] Invalid Url: ${url}, Error: ${e}`);
      return false;
    }
  }

  private resolveUrl(rawUrl: string | null | undefined): SafeResourceUrl | null {
    if (!rawUrl) return null;
    try {
      const parsedUrl = new URL(rawUrl, window.location.origin);
      return this.isValidProtocol(parsedUrl.href) ? this._sanitizer.bypassSecurityTrustResourceUrl(parsedUrl.href) : null;
    } catch (e) {
      console.warn(`[Embed Widget] Can't resolve Url: ${rawUrl}, Error: ${e}`);
      return null;
    }
  }
}
