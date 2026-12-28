import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SoundService } from './sound.service';
import { UserActivationService } from './user-activation.service';

/** What the fake browser allows: it starts the audio only when `allowsAudio` is true. */
const browser = { allowsAudio: true };

const param = () => ({ value: 1, setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn() });
const node = () => ({ connect: vi.fn(<T>(next: T) => next), disconnect: vi.fn() });

/** A Web Audio context that records the sounds it plays. */
class FakeAudioContext {
  public static readonly made: FakeAudioContext[] = [];
  public state: 'suspended' | 'running' | 'closed' = 'suspended';
  public currentTime = 0;
  public readonly destination = {};
  public readonly sampleRate = 48000;
  public readonly oscillators: { type: string; frequency: { value: number }; start: ReturnType<typeof vi.fn> }[] = [];
  public readonly sources: { loop: boolean; start: ReturnType<typeof vi.fn>; stop: ReturnType<typeof vi.fn> }[] = [];
  public readonly gains: { gain: { value: number } }[] = [];

  constructor() {
    FakeAudioContext.made.push(this);
  }

  public resume = vi.fn(() => {
    if (!browser.allowsAudio) return Promise.reject(new DOMException('Blocked', 'NotAllowedError'));
    this.state = 'running';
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
  const setSound = (sound: { disableSound: boolean; muteApp?: boolean }) => service.applySettings({ muteApp: false, ...sound });
  let service: SoundService;
  let activation: UserActivationService;

  const context = () => FakeAudioContext.made[0];
  const touch = () => document.body.dispatchEvent(new Event('pointerup', { bubbles: true }));
  const flush = () => new Promise(resolve => setTimeout(resolve));

  beforeEach(() => {
    FakeAudioContext.made.length = 0;
    browser.allowsAudio = true;
    vi.stubGlobal('AudioContext', FakeAudioContext);
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)) })));
    service = TestBed.inject(SoundService);
    setSound({ disableSound: false, muteApp: false });
    activation = TestBed.inject(UserActivationService);
  });

  afterEach(() => vi.unstubAllGlobals());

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

  it('keeps the app sounds silent when the user mutes them or disables all sounds', async () => {
    activation.hasBeenActive.set(true);

    setSound({ disableSound: false, muteApp: true });
    service.beep();
    service.chime('disconnected');
    service.play('notification');
    setSound({ disableSound: true, muteApp: false });
    service.beep();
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
    setSound({ disableSound: false, muteApp: true });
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
    setSound({ disableSound: true });
    touch();
    setSound({ disableSound: false });

    touch();
    expect(context().state).toBe('running');

    touch();
    expect(context().resume).toHaveBeenCalledTimes(1);
  });

  it('makes no audio at the first touch when the user disabled all sounds', () => {
    setSound({ disableSound: true });

    touch();

    expect(FakeAudioContext.made).toHaveLength(0);
  });

  it('leaves the other apps their sound on iOS, except while an alarm loops', () => {
    const audioSession = { type: 'auto' };
    vi.stubGlobal('navigator', { audioSession });
    TestBed.resetTestingModule();
    service = TestBed.inject(SoundService);
    setSound({ disableSound: true });
    expect(audioSession.type).toBe('ambient');

    const alarm = service.loop('alarm');
    expect(audioSession.type).toBe('playback');

    alarm.stop();
    expect(audioSession.type).toBe('ambient');
  });

  it('starts no sound for an alarm stopped before its file loaded', async () => {
    service.loop('alarm').stop();
    await flush();

    expect(context().sources).toHaveLength(0);
  });

  it('mutes an alarm and brings it back at its volume', () => {
    const alarm = service.loop('warn', 0.5);
    const gain = context().gains[0].gain;

    alarm.setMuted(true);
    expect(gain.value).toBe(0);
    alarm.setMuted(false);
    expect(gain.value).toBe(0.5);
  });
});
