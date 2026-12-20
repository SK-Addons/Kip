import { AuthenticationService, IAuthorizationToken } from './../../core/services/authentication.service';
import { SettingsService } from './../../core/services/settings.service';
import { SignalKConnectionService } from '../../core/services/signalk-connection.service';
import { Component, ElementRef, effect, inject, input, viewChild, untracked } from '@angular/core';
import { SafePipe } from "../../core/pipes/safe.pipe";
import { WidgetRuntimeDirective } from '../../core/directives/widget-runtime.directive';
import { IWidgetSvcConfig } from '../../core/interfaces/widgets-interface';
import { AppService, ITheme } from '../../core/services/app-service';
import { toSignal } from '@angular/core/rxjs-interop';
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
  private readonly appSettings = inject(SettingsService);
  private readonly app = inject(AppService);
  private readonly auth = inject(AuthenticationService);
  private readonly connection = inject(SignalKConnectionService);

  protected iframe = viewChild.required<ElementRef<HTMLIFrameElement>>('freeboardSkIframe');

  private readonly authToken = toSignal<IAuthorizationToken | null>(this.auth.authToken$, { initialValue: null });

  private iframeLoaded = false;
  protected widgetUrlSafe = '';
  public static readonly DEFAULT_CONFIG: IWidgetSvcConfig = {};

  constructor() {
    effect(() => {
      const token = this.authToken();

      untracked(() => {
        const loginToken = token?.token;
        const freeboardUrl = `${this.connection.serverUrl}/@signalk/freeboard-sk/`;
        this.widgetUrlSafe = loginToken ? `${freeboardUrl}?token=${loginToken}` : freeboardUrl;
      });
    });

    effect(() => {
      const nightModeEnabled = this.app.isNightMode();

      untracked(() => {
        if (!this.iframeLoaded) return;
        if(this.appSettings.getRedNightMode()) {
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
