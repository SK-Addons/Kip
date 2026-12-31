import { OverlayContainer } from '@angular/cdk/overlay';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeConfigService } from '../../../test-helpers/config.test-helper';
import { Router } from '@angular/router';
import { Subject } from 'rxjs';
import { ToastService } from '../ui/toast.service';
import { ConfigService } from '../config/config.service';
import { ThemeService } from '../theme/theme.service';
import { DashboardService } from '../dashboard/dashboard.service';
import { DragStateService } from '../dashboard/drag-state.service';
import { ShortcutsService } from './shortcuts.service';
import { SidebarsService } from '../ui/sidebars.service';
import { ScreenService } from '../platform/screen.service';

/** Which action each key asks for, and where. Whether the action is allowed is tested with the service that does it. */
describe('ShortcutsService', () => {
  const actions = {
    toggleActions: vi.fn(),
    toggleAlerts: vi.fn(),
    navigateToNextDashboard: vi.fn(),
    navigateToPreviousDashboard: vi.fn(),
    setEditMode: vi.fn(),
    requestInEdit: vi.fn(),
    navigateToActive: vi.fn(),
    toggleFullScreen: vi.fn(),
    toggleNightMode: vi.fn()
  };
  type Action = keyof typeof actions;
  const isDashboardPage = signal(true);
  const isEditMode = signal(false);
  const config = fakeConfigService();
  const navigate = vi.fn(() => Promise.resolve(true));
  const action = new Subject<void>();
  const offer = vi.fn(() => ({ onAction: () => action }));
  const actionsOpen = signal(false);
  const alertsOpen = signal(false);
  const close = vi.fn(() => { actionsOpen.set(false); alertsOpen.set(false); });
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
    ['Ctrl+Shift+F', 'toggleFullScreen'],
    ['f', 'toggleFullScreen'],
    ['Ctrl+Shift+N', 'toggleNightMode'],
    ['n', 'toggleNightMode'],
    ['N', 'toggleNightMode']
  ];
  const ON_A_DASHBOARD: [string, Action][] = [
    ['Ctrl+Shift+ArrowLeft', 'toggleActions'],
    ['ArrowLeft', 'toggleActions'],
    ['Ctrl+Shift+ArrowRight', 'toggleAlerts'],
    ['ArrowRight', 'toggleAlerts'],
    ['Ctrl+Shift+ArrowUp', 'navigateToNextDashboard'],
    ['ArrowUp', 'navigateToNextDashboard'],
    ['Ctrl+Shift+ArrowDown', 'navigateToPreviousDashboard'],
    ['ArrowDown', 'navigateToPreviousDashboard'],
    ['Ctrl+Shift+E', 'setEditMode'],
    ['e', 'setEditMode']
  ];

  beforeEach(() => {
    added = [];
    vi.clearAllMocks();
    isDashboardPage.set(true);
    isEditMode.set(false);
    config.setSettings({ singleKeyShortcuts: true });
    actionsOpen.set(false);
    alertsOpen.set(false);
    const { toggleActions, toggleAlerts, toggleFullScreen, toggleNightMode, ...dashboard } = actions;
    TestBed.configureTestingModule({
      providers: [
        { provide: SidebarsService, useValue: { toggleActions, toggleAlerts, actionsOpen, alertsOpen, close } },
        { provide: DashboardService, useValue: { ...dashboard, isDashboardPage, isEditMode } },
        { provide: ScreenService, useValue: { toggleFullScreen } },
        { provide: ThemeService, useValue: { toggleNightMode } },
        { provide: ConfigService, useValue: config },
        { provide: ToastService, useValue: { offer } },
        { provide: Router, useValue: { navigate } }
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

  // In an edit, E saves it: tested with the keys of the edit.
  const NOT_IN_EDIT = ON_A_DASHBOARD.filter(([, action]) => action !== 'setEditMode');

  describe.each<[string, () => void, [string, Action][]]>([
    ['on another page', () => isDashboardPage.set(false), ON_A_DASHBOARD],
    ['while the dashboard is edited', () => isEditMode.set(true), NOT_IN_EDIT],
    ['with a dialog or a menu open', () => add('<div class="cdk-overlay-backdrop"></div>'), ON_A_DASHBOARD]
  ])('%s', (_, arrange, without) => {
    beforeEach(() => arrange());

    it.each(ANYWHERE)('%s still asks for %s', (keys, action) => {
      press(keys);
      expect(asked()).toEqual([action]);
    });

    it.each(without)('%s does nothing', keys => {
      press(keys);
      expect(asked()).toEqual([]);
    });
  });

  it.each(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'])('needs no Shift with Ctrl+%s', key => {
    press(`Ctrl+${key}`);
    expect(asked()).toHaveLength(1);
  });

  it.each(['Shift+ArrowLeft', 'Shift+E', 'Shift+N', 'Ctrl+e', 'Ctrl+f', 'Ctrl+n', 'Ctrl+Shift+X', 'Escape', 'a'])('leaves %s alone', keys => {
    press(keys);
    expect(asked()).toEqual([]);
  });

  describe('on a page that is no dashboard', () => {
    beforeEach(() => isDashboardPage.set(false));

    it('goes back to Settings with the left arrow, as the back button of its header', () => {
      press('ArrowLeft', add('<button></button>'));
      expect(navigate).toHaveBeenCalledExactlyOnceWith(['/settings']);
      expect(asked()).toEqual([]);
    });

    it.each(['<input>', '<input type="range">', '<input type="radio">', '<select></select>'])('leaves the left arrow to %s', html => {
      press('ArrowLeft', add(html));
      expect(navigate).not.toHaveBeenCalled();
    });

    it('stays when a side bar is over it', () => {
      actionsOpen.set(true);
      press('ArrowLeft');
      expect(navigate).not.toHaveBeenCalled();
    });

    it.each(['<button></button>', '<input>'])('closes it with Escape, also from %s', html => {
      press('Escape', add(html));
      expect(asked()).toEqual(['navigateToActive']);
    });

    it.each<[string, () => void]>([
      ['a dialog or a menu', () => { add('<div class="cdk-overlay-backdrop"></div>'); press('Escape'); }],
      ['a side bar', () => { alertsOpen.set(true); press('Escape'); }],
      ['a panel that has taken the key', () => {
        const panel = add('<div></div>');
        panel.addEventListener('keydown', event => event.preventDefault());
        panel.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      }],
      ['a dashboard that is dragged', () => { TestBed.inject(DragStateService).isDragging.set(true); press('Escape'); }]
    ])('leaves it open when Escape is for %s', (_, act) => {
      act();
      expect(asked()).toEqual([]);
    });
  });

  describe('a key alone', () => {
    const ALONE = ['n', 'f', 'e', 'ArrowLeft', 'ArrowDown'];

    it.each([
      '<input>', '<input type="search">', '<input type="password">', '<textarea></textarea>', '<div contenteditable><p></p></div>',
      '<div role="combobox" tabindex="0"></div>', '<div role="menu"><button></button></div>'
    ])('is for the text or the list of choices in %s', html => {
      const field = add(html);
      ALONE.forEach(key => press(key, field.firstElementChild ?? field));
      expect(asked()).toEqual([]);
    });

    it.each(['<button></button>', '<input type="checkbox">', '<input readonly>'])('works from %s, where nothing is written', html => {
      press('n', add(html));
      expect(asked()).toEqual(['toggleNightMode']);
    });

    it('is for the control that uses it, such as a slider', () => {
      const slider = add('<div tabindex="0"></div>');
      slider.addEventListener('keydown', event => event.preventDefault());
      slider.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true }));
      expect(asked()).toEqual([]);
    });

    it('is for the page in an iframe', () => {
      const page = (add('<iframe></iframe>') as HTMLIFrameElement).contentDocument!;
      page.addEventListener('keydown', event => TestBed.inject(ShortcutsService).handle(event));
      ALONE.forEach(key => page.body.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true })));
      expect(asked()).toEqual([]);
    });

    it('does nothing for a letter when the option is off, only with Ctrl and Shift', () => {
      config.setSettings({ singleKeyShortcuts: false });
      ['n', 'f', 'e'].forEach(key => press(key));
      expect(asked()).toEqual([]);
      press('ArrowLeft');
      press('Ctrl+Shift+N');
      expect(asked()).toEqual(['toggleActions', 'toggleNightMode']);
    });
  });

  describe('to who uses a combination of before', () => {
    it.each(['Ctrl+Shift+ArrowLeft', 'Ctrl+Shift+N'])('says once that %s has changed, and opens the help on request', keys => {
      press(keys);
      press(keys);
      expect(asked()).toHaveLength(1);
      expect(offer).toHaveBeenCalledTimes(1);
      action.next();
      expect(navigate).toHaveBeenCalledWith(['/help', 'welcome.md']);
    });

    it('also says it on a page where the arrows no longer work', () => {
      isDashboardPage.set(false);
      press('Ctrl+Shift+ArrowLeft');
      expect(asked()).toEqual([]);
      expect(offer).toHaveBeenCalledTimes(1);
    });

    it('says nothing where the combination is still needed, nor for one key', () => {
      press('Ctrl+Shift+F', add('<input>'));
      press('n');
      config.setSettings({ singleKeyShortcuts: false });
      press('Ctrl+Shift+N');
      expect(offer).not.toHaveBeenCalled();
    });
  });

  it('starts the edit with no side bar over it', () => {
    alertsOpen.set(true);
    press('e');
    expect(alertsOpen()).toBe(false);
    expect(asked()).toEqual(['setEditMode']);
  });

  it('changes no dashboard under an open side bar, and closes or changes the bar', () => {
    alertsOpen.set(true);
    ['ArrowUp', 'ArrowDown', 'Ctrl+ArrowUp', 'ArrowRight'].forEach(keys => press(keys));
    expect(asked()).toEqual(['toggleAlerts']);
  });

  it('ignores a key without a name, as the browser sends when it fills a form', () => {
    const handle = () => TestBed.inject(ShortcutsService).handle(new Event('keydown') as KeyboardEvent);
    expect(handle).not.toThrow();
    expect(handle()).toBe(false);
  });

  describe('while a dashboard is edited', () => {
    beforeEach(() => isEditMode.set(true));

    it.each([['a', 'add'], ['Ctrl+Shift+A', 'add'], ['e', 'save'], ['Ctrl+Shift+E', 'save'], ['Escape', 'cancel']])('%s asks to %s', (key, request) => {
      press(key);
      expect(actions.requestInEdit).toHaveBeenCalledExactlyOnceWith(request);
    });

    it.each<[string, () => void]>([
      ['with a dialog or a menu open', () => { add('<div class="cdk-overlay-backdrop"></div>'); press('Escape'); }],
      ['during a move, which Escape cancels', () => { TestBed.inject(DragStateService).isDragging.set(true); press('Escape'); }],
      ['for a key that something else took', () => {
        const dialog = add('<div></div>');
        dialog.addEventListener('keydown', event => event.preventDefault());
        dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      }],
      ['with Ctrl', () => press('Ctrl+a')],
      ['in a text', () => press('a', add('<input>'))],
      ['for a page in an iframe', () => {
        const page = (add('<iframe></iframe>') as HTMLIFrameElement).contentDocument!;
        let isTaken: boolean | undefined;
        page.addEventListener('keydown', event => isTaken = TestBed.inject(ShortcutsService).handle(event));
        page.body.dispatchEvent(new (page.defaultView as Window & typeof globalThis).KeyboardEvent('keydown', { key: 'a', bubbles: true }));
        expect(isTaken).toBe(false);
      }]
    ])('they do nothing %s', (_, act) => {
      act();
      expect(actions.requestInEdit).not.toHaveBeenCalled();
    });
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
      const { toggleActions, toggleAlerts, toggleFullScreen, toggleNightMode, ...dashboard } = actions;
      TestBed.configureTestingModule({
        providers: [
          { provide: SidebarsService, useValue: { toggleActions, toggleAlerts, actionsOpen, alertsOpen, close } },
          { provide: DashboardService, useValue: { ...dashboard, isDashboardPage, isEditMode } },
          { provide: ScreenService, useValue: { toggleFullScreen } },
          { provide: ThemeService, useValue: { toggleNightMode } },
          { provide: ConfigService, useValue: config },
        { provide: ToastService, useValue: { offer } },
        { provide: Router, useValue: { navigate } }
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
      alertsOpen.set(true);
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
