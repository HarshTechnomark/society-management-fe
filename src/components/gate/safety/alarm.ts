/**
 * The SOS alarm (BR-27-58): a two-tone siren made with Web Audio (no sound file), looped until the alert is
 * acknowledged. "Silence" stops the sound for a moment; while the alert is still RAISED it sounds again at full level
 * every 30 seconds, with a `[600, 300, 600]` vibration each time. When the browser keeps the audio context suspended
 * the screen shows "Sound is blocked. Tap here." and the visual alarm goes on.
 */
import { gateAudioContext } from '@/lib/gate/session/kiosk';
import { ALARM_RESOUND_MS, VIBRATE_PATTERN } from './sosState';

/** What the controller needs from the audio side (replaced in tests). */
export interface AlarmSound {
  play(): void;
  stop(): void;
  /** True when the browser keeps the sound blocked (context suspended). */
  blocked(): boolean;
  /** Try again after a tap (a user gesture may resume the context). */
  resume(): Promise<boolean>;
}

export interface AlarmDeps {
  sound: () => AlarmSound | null;
  vibrate: (pattern: number[]) => void;
  setInterval: (fn: () => void, ms: number) => unknown;
  clearInterval: (id: unknown) => void;
  onChange?: () => void;
}

export interface Alarm {
  /** Ring while `on` is true (the view says an alert is RAISED). */
  set(on: boolean): void;
  /** Stop the sound until the next 30-second re-sound. */
  silence(): void;
  /** A tap on "Sound is blocked": resume the context and play again. */
  unblock(): Promise<void>;
  readonly ringing: boolean;
  readonly sounding: boolean;
  readonly blocked: boolean;
  dispose(): void;
}

export function createAlarm(deps: AlarmDeps): Alarm {
  let on = false;
  let sounding = false;
  let timer: unknown = null;
  let sound: AlarmSound | null = null;
  const changed = () => deps.onChange?.();

  const ring = () => {
    sound ??= deps.sound();
    sound?.stop();
    sound?.play();
    sounding = true;
    try {
      deps.vibrate(VIBRATE_PATTERN);
    } catch {
      /* no vibration motor */
    }
    changed();
  };
  const halt = () => {
    sound?.stop();
    sounding = false;
  };

  return {
    set(next) {
      if (next === on) return;
      on = next;
      if (on) {
        ring();
        timer = deps.setInterval(() => on && ring(), ALARM_RESOUND_MS);
      } else {
        if (timer !== null) deps.clearInterval(timer);
        timer = null;
        halt();
        changed();
      }
    },
    silence() {
      if (!sounding) return;
      halt();
      changed();
    },
    async unblock() {
      if (!sound) return;
      if (await sound.resume()) {
        if (on) ring();
      }
      changed();
    },
    get ringing() {
      return on;
    },
    get sounding() {
      return sounding;
    },
    get blocked() {
      return on && !!sound?.blocked();
    },
    dispose() {
      if (timer !== null) deps.clearInterval(timer);
      timer = null;
      halt();
      on = false;
    },
  };
}

// ------------------------------------------------------------------ the Web Audio siren

const SAMPLE_RATE = 22_050;

/** One second of a square-ish two-tone siren (880 Hz then 660 Hz), as raw samples. */
export function sirenSamples(rate = SAMPLE_RATE): Float32Array {
  const out = new Float32Array(rate);
  for (let i = 0; i < rate; i++) {
    const f = i < rate / 2 ? 880 : 660;
    const s = Math.sin((2 * Math.PI * f * i) / rate);
    out[i] = 0.8 * Math.sign(s) * Math.min(1, Math.abs(s) * 3);
  }
  return out;
}

/** The browser siren: the console's unlocked context (shift login) or a new one. */
export function webAudioSiren(): AlarmSound | null {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ??
    (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  let ctx: AudioContext | null = gateAudioContext();
  if (!ctx && Ctor) {
    try {
      ctx = new Ctor();
    } catch {
      ctx = null;
    }
  }
  if (!ctx) return null;
  const c = ctx;
  let src: AudioBufferSourceNode | null = null;
  const buffer = (() => {
    try {
      const b = c.createBuffer(1, SAMPLE_RATE, SAMPLE_RATE);
      b.getChannelData(0).set(sirenSamples());
      return b;
    } catch {
      return null;
    }
  })();
  return {
    play() {
      if (!buffer) return;
      if (c.state === 'suspended') void c.resume().catch(() => undefined);
      try {
        const gain = c.createGain();
        gain.gain.value = 1;
        src = c.createBufferSource();
        src.buffer = buffer;
        src.loop = true;
        src.connect(gain).connect(c.destination);
        src.start();
      } catch {
        src = null;
      }
    },
    stop() {
      try {
        src?.stop();
      } catch {
        /* already stopped */
      }
      src = null;
    },
    blocked: () => c.state === 'suspended',
    async resume() {
      try {
        await c.resume();
      } catch {
        /* still blocked */
      }
      return c.state !== 'suspended';
    },
  };
}

/** The real controller for the console. */
export function browserAlarm(onChange: () => void): Alarm {
  return createAlarm({
    sound: webAudioSiren,
    vibrate: p => {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') navigator.vibrate(p);
    },
    setInterval: (fn, ms) => setInterval(fn, ms),
    clearInterval: id => clearInterval(id as ReturnType<typeof setInterval>),
    onChange,
  });
}
