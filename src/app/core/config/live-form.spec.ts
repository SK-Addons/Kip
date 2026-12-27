import { createEnvironmentInjector, EnvironmentInjector, Injector, runInInjectionContext, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { debounce, required } from '@angular/forms/signals';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { liveForm, settingsForm } from './live-form';
import { ConfigService } from './config.service';
import { fakeConfigService, type IFakeConfigService } from '../../../test-helpers/config.test-helper';

interface IValues { name: string; on: boolean }

describe('liveForm', () => {
  let saved: ReturnType<typeof signal<IValues>>;
  let save: ReturnType<typeof vi.fn<(changes: Partial<IValues>) => void>>;

  beforeEach(() => {
    saved = signal<IValues>({ name: 'Mast', on: false });
    save = vi.fn((changes: Partial<IValues>) => saved.update(values => ({ ...values, ...changes })));
  });

  function create() {
    return runInInjectionContext(TestBed.inject(Injector), () => liveForm(saved, save, path => required(path.name)));
  }

  it('shows the saved values', () => {
    const form = create();

    expect(form.name().value()).toBe('Mast');
    expect(form.on().value()).toBe(false);
  });

  it('saves a valid change at once, only what changed', () => {
    const form = create();
    TestBed.tick();

    form.on().value.set(true);
    TestBed.tick();

    expect(save).toHaveBeenCalledExactlyOnceWith({ on: true });
    expect(saved().on).toBe(true);
  });

  it('keeps an invalid change in the form without saving it, then saves it once fixed', () => {
    const form = create();
    TestBed.tick();

    form.name().value.set('');
    TestBed.tick();
    expect(save).not.toHaveBeenCalled();
    expect(form.name().value()).toBe('');

    form.name().value.set('Helm');
    TestBed.tick();
    expect(save).toHaveBeenCalledExactlyOnceWith({ name: 'Helm' });
  });

  it('saves a valid field while another one waits for the user to fix it', () => {
    const form = create();
    TestBed.tick();
    form.name().value.set('');
    TestBed.tick();

    form.on().value.set(true);
    TestBed.tick();

    expect(save).toHaveBeenCalledExactlyOnceWith({ on: true });
    expect(form.name().value()).toBe('');
  });

  it('shows the saved value again when the store refuses the change', () => {
    save.mockImplementation(() => undefined);
    const form = create();
    TestBed.tick();

    form.on().value.set(true);
    TestBed.tick();

    expect(save).toHaveBeenCalledExactlyOnceWith({ on: true });
    expect(form.on().value()).toBe(false);
  });

  it('keeps what the user is changing in a field when another value is saved elsewhere', () => {
    const form = create();
    TestBed.tick();
    form.name().value.set('');
    TestBed.tick();

    saved.update(values => ({ ...values, on: true }));
    TestBed.tick();

    expect(form.on().value()).toBe(true);
    expect(form.name().value()).toBe('');
    expect(save).not.toHaveBeenCalled();
  });

  it('saves what a field waiting for the user to leave it holds when the form goes', () => {
    const scope = createEnvironmentInjector([], TestBed.inject(EnvironmentInjector));
    const form = runInInjectionContext(scope, () => liveForm(saved, save, path => debounce(path.name, 'blur')));
    TestBed.tick();

    form.name().controlValue.set('Helm');
    TestBed.tick();
    expect(save).not.toHaveBeenCalled();

    scope.destroy();

    expect(save).toHaveBeenCalledExactlyOnceWith({ name: 'Helm' });
  });

  it('shows a change saved elsewhere', () => {
    const form = create();
    TestBed.tick();

    saved.set({ name: 'Helm', on: true });
    TestBed.tick();

    expect(form.name().value()).toBe('Helm');
    expect(form.on().value()).toBe(true);
    expect(save).not.toHaveBeenCalled();
  });
});

describe('settingsForm', () => {
  let config: IFakeConfigService;

  beforeEach(() => {
    config = fakeConfigService({ splitShellEnabled: false, splitShellSide: 'left' });
    TestBed.configureTestingModule({ providers: [{ provide: ConfigService, useValue: config }] });
  });

  it('shows the settings it names and saves a change through ConfigService', () => {
    const form = runInInjectionContext(TestBed.inject(Injector), () => settingsForm(['splitShellEnabled', 'splitShellSide']));
    TestBed.tick();

    expect(form.splitShellSide().value()).toBe('left');
    form.splitShellEnabled().value.set(true);
    TestBed.tick();

    expect(config.setSettings).toHaveBeenCalledExactlyOnceWith({ splitShellEnabled: true });
    expect(config.settings.splitShellEnabled()).toBe(true);
  });
});
