import { OverlayContainer } from '@angular/cdk/overlay';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ThemeService } from '../theme/theme.service';
import { DashboardService } from '../dashboard/dashboard.service';
import { ShortcutsService } from './shortcuts.service';
import { SidebarsService } from '../ui/sidebars.service';
import { ScreenService } from '../platform/screen.service';

/** Which action each key asks for, and where. Whether the action is allowed is tested with the service that does it. */
describe('ShortcutsService', () => {
  const actions = {
    toggleActions: vi.fn(),
    toggleNotifications: vi.fn(),
    navigateToNextDashboard: vi.fn(),
    navigateToPreviousDashboard: vi.fn(),
    setEditMode: vi.fn(),
    toggleFullScreen: vi.fn(),
    toggleNightMode: vi.fn()
  };
  type Action = keyof typeof actions;
  const isDashboardPage = signal(true);
  const actionsOpen = signal(false);
  const notificationsOpen = signal(false);
  const close = vi.fn(() => { actionsOpen.set(false); notificationsOpen.set(false); });
  let added: HTMLElement[];

  const add = (html: string): HTMLElement => {
    const host = document.body.appendChild(document.createElement('div'));
    host.innerHTML = html;
    added.push(host);
    return host.firstElementChild as HTMLElement;
  };
  const press = (keys: string, target: EventTarget = document.body) => {
    const parts = keys.split('+');
    target.dispatchEvent(new KeyboardEvent('keydown', {
      key: parts.at(-1), ctrlKey: parts.includes('Ctrl'), shiftKey: parts.includes('Shift'), bubbles: true
    }));
  };
  const asked = () => (Object.keys(actions) as Action[]).filter(name => actions[name].mock.calls.length > 0);

  const ANYWHERE: [string, Action][] = [
    ['Ctrl+Shift+ArrowLeft', 'toggleActions'],
    ['Ctrl+Shift+ArrowRight', 'toggleNotifications'],
    ['Ctrl+Shift+F', 'toggleFullScreen'],
    ['Ctrl+Shift+N', 'toggleNightMode']
  ];
  const ON_A_DASHBOARD: [string, Action][] = [
    ['Ctrl+Shift+ArrowUp', 'navigateToNextDashboard'],
    ['Ctrl+Shift+ArrowDown', 'navigateToPreviousDashboard'],
    ['Ctrl+Shift+E', 'setEditMode']
  ];

  beforeEach(() => {
    added = [];
    vi.clearAllMocks();
    isDashboardPage.set(true);
    actionsOpen.set(false);
    notificationsOpen.set(false);
    const { toggleActions, toggleNotifications, toggleFullScreen, toggleNightMode, ...dashboard } = actions;
    TestBed.configureTestingModule({
      providers: [
        { provide: SidebarsService, useValue: { toggleActions, toggleNotifications, actionsOpen, notificationsOpen, close } },
        { provide: DashboardService, useValue: { ...dashboard, isDashboardPage } },
        { provide: ScreenService, useValue: { toggleFullScreen } },
        { provide: ThemeService, useValue: { toggleNightMode } }
      ]
    });
    TestBed.inject(ShortcutsService);
  });

  afterEach(() => added.forEach(element => element.remove()));

  it.each([...ANYWHERE, ...ON_A_DASHBOARD])('in front of a dashboard, %s asks for %s', (keys, action) => {
    press(keys);

    expect(asked()).toEqual([action]);
    expect(actions[action]).toHaveBeenCalledTimes(1);
  });

  describe.each<[string, () => void]>([
    ['on another page', () => isDashboardPage.set(false)],
    ['with a dialog or a menu open', () => add('<div class="cdk-overlay-backdrop"></div>')]
  ])('%s', (_, arrange) => {
    beforeEach(() => arrange());

    it.each(ANYWHERE)('%s still asks for %s', (keys, action) => {
      press(keys);
      expect(asked()).toEqual([action]);
    });

    it.each(ON_A_DASHBOARD)('%s does nothing', keys => {
      press(keys);
      expect(asked()).toEqual([]);
    });
  });

  it.each(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'])('needs no Shift with Ctrl+%s', key => {
    press(`Ctrl+${key}`);
    expect(asked()).toHaveLength(1);
  });

  it.each(['Shift+ArrowLeft', 'E', 'Shift+E', 'Ctrl+e', 'Ctrl+f', 'Ctrl+n', 'Ctrl+Shift+X', 'Escape'])('leaves %s alone', keys => {
    press(keys);
    expect(asked()).toEqual([]);
  });

  it.each(['<input>', '<input type="number">', '<textarea></textarea>', '<div contenteditable><p></p></div>'])('leaves the arrows to the text in %s, but not the other keys', html => {
    const field = add(html);
    const target = field.firstElementChild ?? field;

    press('Ctrl+ArrowLeft', target);
    press('Ctrl+Shift+ArrowUp', target);
    expect(asked()).toEqual([]);

    press('Ctrl+Shift+N', target);
    expect(asked()).toEqual(['toggleNightMode']);
  });

  it.each(['<input type="range">', '<input type="checkbox">', '<button></button>'])('takes the arrows in %s, which has no text', html => {
    press('Ctrl+ArrowLeft', add(html));
    expect(asked()).toEqual(['toggleActions']);
  });

  it.each(['Ctrl+Shift+E', 'Ctrl+Shift+F', 'Ctrl+Shift+N'])('closes the actions side bar with %s, as its button does', keys => {
    actionsOpen.set(true);
    press(keys);
    expect(actionsOpen()).toBe(false);
  });

  describe('with the keys of a page in an iframe', () => {
    let page: Document;
    const give = (key: string, target: EventTarget) => {
      let isTaken: boolean | undefined;
      target.addEventListener('keydown', event => isTaken = TestBed.inject(ShortcutsService).handle(event as KeyboardEvent), { once: true });
      target.dispatchEvent(new KeyboardEvent('keydown', { key, ctrlKey: true, shiftKey: true }));
      return isTaken;
    };

    beforeEach(() => { page = (add('<iframe></iframe>') as HTMLIFrameElement).contentDocument!; });

    it('tells which ones it takes', () => {
      expect(give('N', page.body)).toBe(true);
      expect(asked()).toEqual(['toggleNightMode']);

      expect(give('X', page.body)).toBe(false);
      isDashboardPage.set(false);
      expect(give('E', page.body)).toBe(false);
      expect(asked()).toEqual(['toggleNightMode']);
    });

    it('leaves the arrows to a text field of the page', () => {
      expect(give('ArrowLeft', page.body.appendChild(page.createElement('input')))).toBe(false);
      expect(asked()).toEqual([]);
    });
  });

  describe('with the close requests of the browser: back on Android, Escape on a computer', () => {
    /** A close watcher as Chrome makes them: a request goes to the newest, which it ends. */
    class FakeCloseWatcher {
      static readonly active: FakeCloseWatcher[] = [];
      onclose: (() => void) | null = null;
      constructor() { FakeCloseWatcher.active.push(this); }
      destroy(): void { FakeCloseWatcher.active.splice(FakeCloseWatcher.active.indexOf(this), 1); }
      static request(): void {
        const watcher = FakeCloseWatcher.active.at(-1);
        watcher?.destroy();
        watcher?.onclose?.();
      }
    }
    let container: HTMLElement;
    const settle = async () => {
      await Promise.resolve(); // the observer of the overlays
      TestBed.tick();
    };
    const openDialog = (onTap = vi.fn()): HTMLElement => {
      const backdrop = container.appendChild(document.createElement('div'));
      backdrop.className = 'cdk-overlay-backdrop';
      backdrop.addEventListener('click', onTap);
      return backdrop;
    };

    beforeEach(() => {
      FakeCloseWatcher.active.length = 0;
      Object.defineProperty(window, 'CloseWatcher', { configurable: true, value: FakeCloseWatcher });
      TestBed.resetTestingModule();
      const { toggleActions, toggleNotifications, toggleFullScreen, toggleNightMode, ...dashboard } = actions;
      TestBed.configureTestingModule({
        providers: [
          { provide: SidebarsService, useValue: { toggleActions, toggleNotifications, actionsOpen, notificationsOpen, close } },
          { provide: DashboardService, useValue: { ...dashboard, isDashboardPage } },
          { provide: ScreenService, useValue: { toggleFullScreen } },
          { provide: ThemeService, useValue: { toggleNightMode } }
        ]
      });
      TestBed.inject(ShortcutsService);
      container = TestBed.inject(OverlayContainer).getContainerElement();
      TestBed.tick();
    });

    afterEach(() => {
      Reflect.deleteProperty(window, 'CloseWatcher');
      container.replaceChildren();
    });

    it('leaves them to the browser when nothing is open', () => {
      expect(FakeCloseWatcher.active).toHaveLength(0);
    });

    it('closes an open side bar', async () => {
      actionsOpen.set(true);
      await settle();

      FakeCloseWatcher.request();
      await settle();

      expect(close).toHaveBeenCalledTimes(1);
      expect(FakeCloseWatcher.active).toHaveLength(0);
    });

    it('closes the dialog in front first, as a tap on its backdrop, then the side bar under it', async () => {
      const onTap = vi.fn();
      notificationsOpen.set(true);
      const backdrop = openDialog(onTap);
      await settle();

      FakeCloseWatcher.request();
      expect(onTap).toHaveBeenCalledTimes(1);
      expect(close).not.toHaveBeenCalled();

      backdrop.remove(); // the dialog closed
      await settle();
      FakeCloseWatcher.request();
      expect(close).toHaveBeenCalledTimes(1);
    });

    it('stops listening once what was open is closed another way', async () => {
      const backdrop = openDialog();
      await settle();
      expect(FakeCloseWatcher.active).toHaveLength(1);

      backdrop.remove();
      await settle();
      expect(FakeCloseWatcher.active).toHaveLength(0);
    });
  });

  it('stops with the app', () => {
    TestBed.resetTestingModule();
    press('Ctrl+Shift+N');
    expect(asked()).toEqual([]);
  });
});
