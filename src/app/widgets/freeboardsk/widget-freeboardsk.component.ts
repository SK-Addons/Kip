import { AuthenticationService } from '../../core/session/authentication.service';
import { ConfigService } from '../../core/config/config.service';
import { SignalKConnectionService } from '../../core/signalk/signalk-connection.service';
import { Component, ElementRef, effect, inject, input, viewChild, untracked } from '@angular/core';
import { SafePipe } from "./safe.pipe";
import { WidgetRuntimeDirective } from '../../core/widget/widget-runtime.directive';
import { IWidgetSvcConfig } from '../../core/interfaces/widgets-interface';
import { ThemeService, ITheme } from '../../core/theme/theme.service';
import { EmbeddedPageDirective } from '../../widget-kit/embedded-page/embedded-page.directive';

interface FreeboardCommandMessage {
  settings?: {
    autoNightMode?: boolean;
  };
  commands?: {
    nightModeEnable?: boolean;
  };
};


@Component({
  selector: 'widget-freeboardsk',
  templateUrl: './widget-freeboardsk.component.html',
  imports: [SafePipe, EmbeddedPageDirective]
})
export class WidgetFreeboardskComponent {
  public id = input<string>();
  public type = input<string>();
  public theme = input<ITheme | null>();

  public disableWidgetShell = input<boolean>(false);
  public swipeDisabled = input<boolean>(false);

  private readonly runtime = inject(WidgetRuntimeDirective, { optional: true });
  private readonly settings = inject(ConfigService).settings;
  private readonly themeService = inject(ThemeService);
  private readonly auth = inject(AuthenticationService);
  private readonly connection = inject(SignalKConnectionService);

  protected iframe = viewChild.required<ElementRef<HTMLIFrameElement>>('freeboardSkIframe');

  private iframeLoaded = false;
  protected widgetUrlSafe = '';
  public static readonly DEFAULT_CONFIG: IWidgetSvcConfig = {};

  constructor() {
    effect(() => {
      // A signed-in user's session cookie reaches Freeboard-SK by itself; a device token goes in the URL.
      const deviceToken = this.auth.deviceTokenToSend();

      untracked(() => {
        const freeboardUrl = `${this.connection.serverUrl}/@signalk/freeboard-sk/`;
        this.widgetUrlSafe = deviceToken ? `${freeboardUrl}?token=${deviceToken}` : freeboardUrl;
      });
    });

    effect(() => {
      const nightModeEnabled = this.themeService.isNightMode();

      untracked(() => {
        if (!this.iframeLoaded) return;
        if(this.settings.redNightMode()) {
          this.sendMessage({ commands: { nightModeEnable: nightModeEnabled } });
        }
      });
    });
  }

  protected onPageLoad(): void {
    this.iframeLoaded = true;
    this.sendMessage({ settings: { autoNightMode: false } });
  }

  private sendMessage(msg: FreeboardCommandMessage, targetOrigin = '*'): void {
    const window = this.iframe()?.nativeElement?.contentWindow;
    if (!window) return;
    if (!this.iframeLoaded) return;

    window.postMessage(msg, targetOrigin);
  }
}
