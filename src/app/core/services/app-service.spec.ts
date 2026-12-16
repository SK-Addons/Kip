import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { AppService } from './app-service';
import { SettingsService } from './settings.service';

describe('AppService', () => {
  let service: AppService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(AppService);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  it('puts the class of the widget title size on the page: medium, then the size the user chooses', () => {
    const titleClasses = () => [...document.body.classList].filter(name => name.startsWith('kip-titles-'));
    const settings = TestBed.inject(SettingsService);

    settings.setWidgetTitleSize(undefined);
    TestBed.tick();
    expect(titleClasses()).toEqual(['kip-titles-medium']);

    settings.setWidgetTitleSize('proportional');
    TestBed.tick();
    expect(titleClasses()).toEqual(['kip-titles-proportional']);
  });
});
