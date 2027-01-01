import { computed, DestroyRef, inject, Service, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AppLifecycleService } from './app-lifecycle.service';
import { isTouchDevice } from './platform.util';
import { BLOCKED_AFTER_MS, UserActivationService } from './user-activation.service';

/** A sound file of KIP: `src/assets/<name>.mp3`. */
export type TSoundName = 'notification' | 'alert' | 'warn' | 'alarm' | 'emergency';

/** A short synthesized sound of KIP: a few notes, played one after the other. */
export type TChimeName = 'connected' | 'disconnected';

/** The settings the sounds follow. */
export interface ISoundSettings {
  /** The app sounds are muted. */
  muteApp: boolean;
  /** No alarm can sound: the emergencies and every level of the notifications are muted or disabled. */
  muteAlarms: boolean;
}

/** A sound that repeats until it is stopped. */
export interface ISoundLoop {
  /** Stops the sound for good. */
  stop(): void;
}

/** Volume of the beeps and chimes: a sine wave is loud at full scale. */
const BEEP_VOLUME = 0.1;
/** Fade in and out of a note, in seconds: a sound that starts or stops at once clicks. */
const BEEP_FADE_S = 0.005;

/** The notes of a chime: each one's pitch in Hz and length in milliseconds, the silence between them, the wave shape. */
interface ISoundChime {
  wave: OscillatorType;
  gapMs: number;
  notes: readonly { frequency: number; durationMs: number }[];
}

const CHIMES: Record<TChimeName, ISoundChime> = {
  // A rising fourth: the connection to the server is back.
  connected: { wave: 'triangle', gapMs: 25, notes: [{ frequency: 587, durationMs: 80 }, { frequency: 784, durationMs: 180 }] },
  // The same fourth, falling: the connection to the server is lost.
  disconnected: { wave: 'triangle', gapMs: 25, notes: [{ frequency: 784, durationMs: 80 }, { frequency: 587, durationMs: 240 }] }
};

/** A short sound that waits longer than this for the browser to start the audio is dropped: it would come too late. */
const LATE_MS = 250;

type AudioContextCtor = typeof AudioContext;
/** Safari: how the page's audio mixes with other apps, and whether the silent switch mutes it. */
type NavigatorWithAudioSession = Navigator & { audioSession?: { type: string } };

/**
 * Plays KIP's sounds, all through one Web Audio context: one place starts the audio, volumes work on iOS too, and loops
 * play without a gap.
 * - App sounds (`beep()`, `chime()`, `play()`): toasts, connection chimes and widget beeps. Silent when the user mutes them.
 * - Alarm sounds (`loop()`): the caller decides when they play.
 *
 * The service outlives the user's session: the session hands it its settings (`applySettings()`). Until then, it
 * plays nothing and starts no audio.
 *
 * Most browsers play sounds only after the user touched the page. When the browser holds the audio back, the service asks
 * `UserActivationService` for a touch and starts the audio during it: the loops then play, the short sounds asked for
 * before are dropped. On a phone or a tablet, it tries the audio as soon as the sounds are on, to ask before the first
 * sound. On a computer it waits for a sound: a display without touch could never close the message. Sound files load at their first use, once.
 *
 * @example
 * const sound = inject(SoundService);
 * sound.beep(880, 300);
 * const alarm = sound.loop('alarm');
 * alarm.stop();
 */
@Service()
export class SoundService {
  private readonly activation = inject(UserActivationService);
  /** The user's settings, unknown until the session hands them. */
  private readonly settings = signal<ISoundSettings | null>(null);
  /** True when the app sounds play: the user's settings are known, and do not mute them. */
  public readonly appSoundsOn = computed(() => this.settings()?.muteApp === false);
  /** True when KIP may play a sound, now or later: the app sounds, or an alarm. */
  public readonly soundOn = computed(() => this.appSoundsOn() || this.settings()?.muteAlarms === false);

  private context: AudioContext | null = null;
  private readonly buffers = new Map<TSoundName, Promise<AudioBuffer | null>>();
  private loopCount = 0;
  /** Runs while the browser has not answered a request to start the audio. */
  private blockedTimer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    this.updateAudioSession(); // before anything plays, the video that keeps the screen on included
    this.activation.touched$.pipe(takeUntilDestroyed()).subscribe(() => this.startDuringTouch());
    // iOS suspends the audio while KIP is in the background. An alarm that cannot start again asks for a touch.
    inject(AppLifecycleService).resumed$.pipe(takeUntilDestroyed()).subscribe(() => {
      const context = this.context;
      if (!context || context.state === 'running') return;
      if (this.loopCount > 0) void this.start(context);
      else context.resume().catch(() => undefined);
    });
    inject(DestroyRef).onDestroy(() => {
      this.stopBlockedTimer();
      if (!this.context) return;
      this.context.onstatechange = null;
      this.context.close().catch(() => undefined);
    });
  }

  /**
   * Follows the user's sound settings.
   *
   * @param settings What is muted.
   * @example sound.applySettings({ muteApp: true, muteAlarms: false });
   */
  public applySettings(settings: ISoundSettings): void {
    this.settings.set(settings);
    if (!this.soundOn()) {
      if (!this.loopCount) this.stopWaiting();
    } else if (isTouchDevice() && !this.activation.hasBeenActive()) {
      const context = this.getContext();
      if (context && context.state !== 'running') void this.start(context);
    }
  }

  /**
   * Plays a short sine beep: an app sound.
   *
   * @param frequency Pitch in Hz.
   * @param durationMs Length in milliseconds.
   *
   * @example
   * sound.beep(450, 100);
   */
  public beep(frequency = 440, durationMs = 100): void {
    if (!this.appSoundsOn()) return;
    this.playSoon(context => this.tone(context, 'sine', frequency, context.currentTime, durationMs));
  }

  /**
   * Plays a chime: a few short notes, one after the other. An app sound.
   *
   * @param name The chime.
   *
   * @example
   * sound.chime('disconnected');
   */
  public chime(name: TChimeName): void {
    if (!this.appSoundsOn()) return;
    const { wave, gapMs, notes } = CHIMES[name];
    this.playSoon(context => {
      let start = context.currentTime;
      for (const note of notes) {
        this.tone(context, wave, note.frequency, start, note.durationMs);
        start += (note.durationMs + gapMs) / 1000;
      }
    });
  }

  /**
   * Plays a sound file once: an app sound.
   *
   * @param name The sound file.
   * @param volume From 0 to 1.
   *
   * @example
   * sound.play('notification', 0.3);
   */
  public play(name: TSoundName, volume = 1): void {
    if (!this.appSoundsOn()) return;
    this.playSoon(context => void this.load(context, name).then(buffer => {
      if (!buffer) return;
      const source = context.createBufferSource();
      const gain = context.createGain();
      source.buffer = buffer;
      gain.gain.value = volume;
      source.connect(gain).connect(context.destination);
      source.onended = () => {
        source.disconnect();
        gain.disconnect();
      };
      source.start();
    }));
  }

  /**
   * Plays a sound file over and over until `stop()`: an alarm sound. Muting the app sounds does not silence it; the
   * caller checks whether the alarm is muted. When the browser holds the audio back, the sound starts at the user's
   * next touch. On iOS it plays as media while it lasts: through the silent switch.
   *
   * @param name The sound file.
   * @param volume From 0 to 1.
   * @returns The loop, to stop it.
   *
   * @example
   * const alarm = sound.loop('emergency');
   * alarm.stop();
   */
  public loop(name: TSoundName, volume = 1): ISoundLoop {
    const context = this.getContext();
    if (!context) return { stop: () => undefined };

    this.loopCount++;
    this.updateAudioSession();
    const gain = context.createGain();
    gain.gain.value = volume;
    gain.connect(context.destination);
    let source: AudioBufferSourceNode | null = null;
    let stopped = false;

    void this.load(context, name).then(buffer => {
      if (!buffer || stopped) return;
      source = context.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      source.connect(gain);
      source.start();
    });
    if (context.state !== 'running') void this.start(context);

    return {
      stop: () => {
        if (stopped) return;
        stopped = true;
        source?.stop();
        source?.disconnect();
        gain.disconnect();
        this.loopCount--;
        this.updateAudioSession();
      }
    };
  }

  /**
   * Starts the audio during the user's touch, which Safari requires: a sound asked for later, outside a touch, then
   * plays. Any touch does it while the audio does not run: the first one can come before the settings are known, or
   * while the user muted every sound, and then starts nothing. A silent sound plays too: some iOS
   * versions start the audio only when a sound plays during the touch. Refused during a touch, the audio is refused for
   * another reason: no new ask.
   */
  private startDuringTouch(): void {
    if (!this.soundOn() && !this.loopCount) return;
    const context = this.getContext();
    if (!context || context.state === 'running') return;
    this.stopBlockedTimer();
    context.resume().catch(() => undefined);
    const silence = context.createBufferSource();
    silence.buffer = context.createBuffer(1, 1, context.sampleRate);
    silence.connect(context.destination);
    silence.onended = () => silence.disconnect();
    silence.start();
  }

  private stopBlockedTimer(): void {
    clearTimeout(this.blockedTimer);
    this.blockedTimer = undefined;
  }

  /** Plays one note on the audio clock, from `start` (seconds), with a short fade in and out. */
  private tone(context: AudioContext, wave: OscillatorType, frequency: number, start: number, durationMs: number): void {
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    const end = start + durationMs / 1000;
    const fade = Math.min(BEEP_FADE_S, (end - start) / 2);
    oscillator.type = wave;
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(BEEP_VOLUME, start + fade);
    gain.gain.setValueAtTime(BEEP_VOLUME, end - fade);
    gain.gain.linearRampToValueAtTime(0, end);
    oscillator.connect(gain).connect(context.destination);
    oscillator.onended = () => {
      oscillator.disconnect();
      gain.disconnect();
    };
    oscillator.start(start);
    oscillator.stop(end);
  }

  /** Plays a short sound now when the audio runs, or as soon as the browser starts it, unless that comes too late. */
  private playSoon(play: (context: AudioContext) => void): void {
    const context = this.getContext();
    if (!context) return;
    if (context.state === 'running') {
      play(context);
      return;
    }
    const asked = performance.now();
    void this.start(context).then(running => {
      if (running && performance.now() - asked <= LATE_MS) play(context);
    });
  }

  /** Asks the browser to start the audio, and the user for a touch when the browser holds it back. */
  private start(context: AudioContext): Promise<boolean> {
    // One wait for all the sounds: those that follow do not put the question off.
    this.blockedTimer ??= setTimeout(() => this.askForTouch(context), BLOCKED_AFTER_MS);
    return context.resume().then(
      () => context.state === 'running',
      () => {
        this.askForTouch(context);
        return false;
      }
    );
  }

  /** The browser holds the audio back: asks the user for a touch, unless nothing can sound any more. */
  private askForTouch(context: AudioContext): void {
    this.stopBlockedTimer();
    if (context.state !== 'running' && (this.soundOn() || this.loopCount)) this.activation.request('sound');
  }

  /** The audio runs, or is no longer needed: nothing waits for the user's touch. */
  private stopWaiting(): void {
    this.stopBlockedTimer();
    this.activation.cancel('sound');
  }

  private getContext(): AudioContext | null {
    if (this.context) return this.context;
    if (typeof window === 'undefined') return null;
    const Ctor: AudioContextCtor | undefined = window.AudioContext
      ?? (window as typeof window & { webkitAudioContext?: AudioContextCtor }).webkitAudioContext;
    if (!Ctor) return null;
    const context = new Ctor();
    context.onstatechange = () => {
      if (context.state === 'running') this.stopWaiting();
    };
    this.context = context;
    return context;
  }

  /** Loads and decodes a sound file once. A file that fails to load is tried again at its next use. */
  private load(context: AudioContext, name: TSoundName): Promise<AudioBuffer | null> {
    let buffer = this.buffers.get(name);
    if (!buffer) {
      buffer = fetch(`assets/${name}.mp3`)
        .then(response => {
          if (!response.ok) throw new Error(`HTTP ${response.status}`);
          return response.arrayBuffer();
        })
        .then(data => context.decodeAudioData(data))
        .catch((error: unknown) => {
          this.buffers.delete(name);
          console.warn(`[Sound Service] Cannot load the "${name}" sound:`, error instanceof Error ? error.message : error);
          return null;
        });
      this.buffers.set(name, buffer);
    }
    return buffer;
  }

  /**
   * iOS: while an alarm plays, the audio plays as media, through the silent switch. Otherwise all that the page plays
   * mixes with the other apps and follows the switch. Left to itself ('auto'), iOS would stop the music of the other
   * apps for the silent video of `ScreenWakeLock`, even with KIP's sounds off.
   */
  private updateAudioSession(): void {
    const session = (navigator as NavigatorWithAudioSession).audioSession;
    if (session) session.type = this.loopCount > 0 ? 'playback' : 'ambient';
  }
}
