import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { ThemeService } from './theme.service';
import { ConfigService } from '../config/config.service';

describe('ThemeService', () => {
  let service: ThemeService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(ThemeService);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  it('puts the class of the widget title size on the page: medium, then the size the user chooses', () => {
    const titleClasses = () => [...document.body.classList].filter(name => name.startsWith('kip-titles-'));
    const config = TestBed.inject(ConfigService);

    config.setSettings({ widgetTitleSize: undefined });
    TestBed.tick();
    expect(titleClasses()).toEqual(['kip-titles-medium']);

    config.setSettings({ widgetTitleSize: 'proportional' });
    TestBed.tick();
    expect(titleClasses()).toEqual(['kip-titles-proportional']);
  });

  it('dims the screen in night mode to the saved brightness, follows its changes, and shows a preview first', () => {
    const config = TestBed.inject(ConfigService);
    const brightness = () => document.body.classList.contains('kip-dimmed')
      ? document.body.style.getPropertyValue('--kip-nightModeBrightness')
      : 'no filter';
    config.setSettings({ nightModeBrightness: 0.4, redNightMode: false });
    TestBed.tick();
    expect(brightness()).toBe('no filter');

    service.isNightMode.set(true);
    TestBed.tick();
    expect(brightness()).toBe('0.4');

    config.setSettings({ nightModeBrightness: 0.6 });
    TestBed.tick();
    expect(brightness()).toBe('0.6');

    service.brightnessPreview.set(0.2);
    TestBed.tick();
    expect(brightness()).toBe('0.2');

    service.brightnessPreview.set(null);
    config.setSettings({ redNightMode: true });
    TestBed.tick();
    expect(brightness()).toBe('no filter');

    config.setSettings({ redNightMode: false });
    TestBed.tick();
    expect(brightness()).toBe('0.6');

    service.isNightMode.set(false);
    TestBed.tick();
    expect(brightness()).toBe('no filter');

    service.brightnessPreview.set(0.3);
    TestBed.tick();
    expect(brightness()).toBe('0.3');
    expect(document.body.classList.contains('kip-dimmed-warm')).toBe(false);

    service.brightnessPreview.set(null);
    TestBed.tick();
    expect(brightness()).toBe('no filter');
  });
});
