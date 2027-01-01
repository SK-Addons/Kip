import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SoundService } from './sound.service';
import { BLOCKED_AFTER_MS, UserActivationService } from './user-activation.service';

/** What the fake browser allows: it starts the audio only when `allowsAudio` is true. Else it refuses, or never answers. */
const browser = { allowsAudio: true, answers: true };

const param = () => ({ value: 1, setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn() });
const node = () => ({ connect: vi.fn(<T>(next: T) => next), disconnect: vi.fn() });

/** A Web Audio context that records the sounds it plays. */
class FakeAudioContext {
  public static readonly made: FakeAudioContext[] = [];
  public state: 'suspended' | 'running' | 'closed' = 'suspended';
  public currentTime = 0;
  public onstatechange: (() => void) | null = null;
  public readonly destination = {};
  public readonly sampleRate = 48000;
  public readonly oscillators: { type: string; frequency: { value: number }; start: ReturnType<typeof vi.fn> }[] = [];
  public readonly sources: { loop: boolean; start: ReturnType<typeof vi.fn>; stop: ReturnType<typeof vi.fn> }[] = [];
  public readonly gains: { gain: { value: number } }[] = [];

  constructor() {
    FakeAudioContext.made.push(this);
  }

  public resume = vi.fn(() => {
    if (!browser.allowsAudio && !browser.answers) return new Promise<void>(() => undefined);
    if (!browser.allowsAudio) return Promise.reject(new DOMException('Blocked', 'NotAllowedError'));
    this.state = 'running';
    this.onstatechange?.();
    return Promise.resolve();
  });
  public close = vi.fn(() => Promise.resolve());
  public decodeAudioData = vi.fn(() => Promise.resolve({}));
  public createBuffer = vi.fn(() => ({}));

  public createOscillator() {
    const oscillator = { ...node(), type: '', frequency: param(), start: vi.fn(), stop: vi.fn(), onended: null };
    this.oscillators.push(oscillator);
    return oscillator;
  }

  public createGain() {
    const gain = { ...node(), gain: param() };
    this.gains.push(gain);
    return gain;
  }

  public createBufferSource() {
    const source = { ...node(), buffer: null, loop: false, start: vi.fn(), stop: vi.fn(), onended: null };
    this.sources.push(source);
    return source;
  }
}


describe('SoundService', () => {
  const setSound = (muteApp: boolean, muteAlarms: boolean) => service.applySettings({ muteApp, muteAlarms });
  let service: SoundService;
  let activation: UserActivationService;

  const context = () => FakeAudioContext.made[0];
  const touch = () => document.body.dispatchEvent(new Event('pointerup', { bubbles: true }));
  const flush = () => new Promise(resolve => setTimeout(resolve));

  beforeEach(() => {
    FakeAudioContext.made.length = 0;
    browser.allowsAudio = true;
    browser.answers = true;
    vi.stubGlobal('AudioContext', FakeAudioContext);
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)) })));
    service = TestBed.inject(SoundService);
    setSound(false, false);
    activation = TestBed.inject(UserActivationService);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('plays nothing until the session hands the user\'s settings', () => {
    TestBed.resetTestingModule();
    service = TestBed.inject(SoundService);

    expect(service.soundOn()).toBe(false);
    expect(service.appSoundsOn()).toBe(false);
  });

  it('plays every sound through one audio context', async () => {
    activation.hasBeenActive.set(true);

    service.beep(450, 100);
    await vi.waitFor(() => expect(context().oscillators).toHaveLength(1));
    service.beep(500, 100);
    service.play('notification');

    expect(FakeAudioContext.made).toHaveLength(1);
    expect(context().oscillators.map(oscillator => oscillator.frequency.value)).toEqual([450, 500]);
    await vi.waitFor(() => expect(context().sources).toHaveLength(1));
  });

  it('plays the notes of a chime one after the other', async () => {
    activation.hasBeenActive.set(true);

    service.chime('connected');

    await vi.waitFor(() => expect(context().oscillators).toHaveLength(2));
    const [first, second] = context().oscillators;
    expect([first.type, second.type]).toEqual(['triangle', 'triangle']);
    expect([first.frequency.value, second.frequency.value]).toEqual([587, 784]);
    expect(first.start).toHaveBeenCalledWith(0);
    expect(second.start.mock.calls[0][0]).toBeCloseTo(0.105); // 80 ms note, then 25 ms of silence
  });

  it('loads a sound file once', async () => {
    activation.hasBeenActive.set(true);

    service.play('notification');
    service.play('notification');

    await vi.waitFor(() => expect(context().sources).toHaveLength(2));
    expect(fetch).toHaveBeenCalledOnce();
  });

  it('keeps the app sounds silent when the user mutes them', async () => {
    activation.hasBeenActive.set(true);

    setSound(true, false);
    service.beep();
    service.chime('disconnected');
    service.play('notification');
    await flush();

    expect(FakeAudioContext.made).toHaveLength(0);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('asks for a touch while the browser holds the audio back, and drops the beeps asked before', async () => {
    browser.allowsAudio = false;

    service.beep();
    await flush();
    expect(activation.waiting()).toEqual(['sound']);

    browser.allowsAudio = true;
    touch();
    await flush();

    expect(context().state).toBe('running');
    expect(context().oscillators).toHaveLength(0);
    service.beep();
    expect(context().oscillators).toHaveLength(1);
  });

  it('loops an alarm, even with the app sounds muted, from the touch on and until it stops', async () => {
    setSound(true, false);
    browser.allowsAudio = false;

    const alarm = service.loop('alarm');
    await vi.waitFor(() => expect(context().sources).toHaveLength(1));
    expect(activation.waiting()).toEqual(['sound']);
    const source = context().sources[0];
    expect(source.loop).toBe(true);
    expect(source.start).toHaveBeenCalledOnce();

    browser.allowsAudio = true;
    touch();
    alarm.stop();

    expect(context().state).toBe('running');
    expect(source.stop).toHaveBeenCalledOnce();
  });

  it('starts the audio at the first touch, for the sounds that come later', async () => {
    touch();
    await flush();

    expect(context().resume).toHaveBeenCalledOnce();
    expect(context().sources[0].start).toHaveBeenCalledOnce(); // a silent sound, which some iOS versions need
    service.beep();
    expect(context().oscillators).toHaveLength(1);
  });

  it('starts the audio at a later touch when the sounds were off at the first one', () => {
    setSound(true, true);
    touch();
    setSound(false, false);

    touch();
    expect(context().state).toBe('running');

    touch();
    expect(context().resume).toHaveBeenCalledTimes(1);
  });

  it('NT-7 starts the audio at a touch for an alarm that comes later, with the app sounds muted', () => {
    setSound(true, false);
    expect(service.soundOn()).toBe(true);
    touch();
    expect(context().state).toBe('running');
  });

  it('makes no audio at the first touch when the user muted every sound', () => {
    setSound(true, true);

    touch();

    expect(FakeAudioContext.made).toHaveLength(0);
  });

  it('leaves the other apps their sound on iOS, except while an alarm loops', () => {
    const audioSession = { type: 'auto' };
    vi.stubGlobal('navigator', { audioSession });
    TestBed.resetTestingModule();
    service = TestBed.inject(SoundService);
    setSound(true, true);
    expect(audioSession.type).toBe('ambient');

    const alarm = service.loop('alarm');
    expect(audioSession.type).toBe('playback');

    alarm.stop();
    expect(audioSession.type).toBe('ambient');
  });

  describe('before the first touch', () => {
    /** Starts the service anew on a phone or a tablet, or on a computer. */
    const startOn = (device: 'touch' | 'computer') => {
      vi.useFakeTimers();
      vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: device === 'touch' } as MediaQueryList);
      TestBed.resetTestingModule();
      FakeAudioContext.made.length = 0;
      service = TestBed.inject(SoundService);
      activation = TestBed.inject(UserActivationService);
    };

    it('asks for nothing when the browser allows the sounds, such as a kiosk', async () => {
      startOn('touch');
      setSound(false, false);
      service.chime('connected');
      await vi.advanceTimersByTimeAsync(BLOCKED_AFTER_MS);

      expect(context().state).toBe('running');
      expect(activation.waiting()).toEqual([]);
    });

    it('asks for a touch on a phone or a tablet before any sound, once the browser has not answered', async () => {
      browser.allowsAudio = browser.answers = false;
      startOn('touch');
      setSound(false, false);
      await vi.advanceTimersByTimeAsync(BLOCKED_AFTER_MS - 1);
      expect(activation.waiting()).toEqual([]);

      await vi.advanceTimersByTimeAsync(1);
      expect(activation.waiting()).toEqual(['sound']);
    });

    it('asks for a touch on a computer only once a sound is held back', async () => {
      browser.allowsAudio = browser.answers = false;
      startOn('computer');
      setSound(false, false);
      await vi.advanceTimersByTimeAsync(BLOCKED_AFTER_MS);
      expect(FakeAudioContext.made).toHaveLength(0);

      service.beep();
      await vi.advanceTimersByTimeAsync(BLOCKED_AFTER_MS);
      expect(activation.waiting()).toEqual(['sound']);
    });

    it('asks for a touch on time, even when sounds keep coming', async () => {
      browser.allowsAudio = browser.answers = false;
      startOn('computer');
      setSound(false, false);
      service.beep();
      await vi.advanceTimersByTimeAsync(BLOCKED_AFTER_MS - 500);
      service.loop('alarm');
      await vi.advanceTimersByTimeAsync(500);

      expect(activation.waiting()).toEqual(['sound']);
    });

    it('no longer asks when the audio starts late, or when the user mutes every sound', async () => {
      browser.allowsAudio = browser.answers = false;
      startOn('touch');
      setSound(false, false);
      await vi.advanceTimersByTimeAsync(BLOCKED_AFTER_MS);
      setSound(true, true);
      expect(activation.waiting()).toEqual([]);

      setSound(false, false);
      await vi.advanceTimersByTimeAsync(BLOCKED_AFTER_MS);
      expect(activation.waiting()).toEqual(['sound']);
      browser.allowsAudio = true;
      await context().resume();
      expect(activation.waiting()).toEqual([]);
    });

    it('does not ask after a touch that came before the browser\'s answer', async () => {
      browser.allowsAudio = browser.answers = false;
      startOn('touch');
      setSound(false, false);
      touch();
      await vi.advanceTimersByTimeAsync(BLOCKED_AFTER_MS);

      expect(activation.waiting()).toEqual([]);
    });
  });

  it('starts no sound for an alarm stopped before its file loaded', async () => {
    service.loop('alarm').stop();
    await flush();

    expect(context().sources).toHaveLength(0);
  });
});
