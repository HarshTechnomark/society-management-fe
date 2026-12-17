/**
 * Console tones and voice prompts (spec 27 BR-27-58, BR-27-61). The four tones (approved, denied, alert, SOS alarm)
 * are generated with Web Audio instead of audio files, so nothing has to be downloaded or precached (the siren is in
 * `safety/alarm.ts`). They use the audio context Shift Login unlocked (`unlockGateAudio`). Voice prompts use
 * `speechSynthesis` in the chosen language when a voice exists (Settings toggle, default off).
 */
import { gateAudioContext, unlockGateAudio } from '../session/kiosk';

export type ToneKind = 'approved' | 'denied' | 'alert';

/** Pure: the notes of each tone as `[frequency Hz, seconds]`. */
export const TONES: Record<ToneKind, [number, number][]> = {
  approved: [
    [660, 0.12],
    [880, 0.2],
  ],
  denied: [
    [330, 0.2],
    [220, 0.3],
  ],
  alert: [
    [880, 0.15],
    [0, 0.08],
    [880, 0.15],
    [0, 0.08],
    [880, 0.15],
  ],
};

export const toneSeconds = (kind: ToneKind): number => TONES[kind].reduce((s, [, d]) => s + d, 0);

export type ToneResult = 'played' | 'blocked' | 'unsupported';

/** Plays a tone. `blocked` when the browser keeps the audio context suspended (show "Sound is blocked. Tap here."). */
export function playTone(
  kind: ToneKind,
  ctx: AudioContext | null = gateAudioContext() ?? unlockGateAudio(),
): ToneResult {
  if (!ctx) return 'unsupported';
  if (ctx.state === 'suspended') void ctx.resume().catch(() => undefined);
  try {
    let at = ctx.currentTime;
    for (const [freq, secs] of TONES[kind]) {
      if (freq > 0) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = freq;
        gain.gain.setValueAtTime(0.6, at);
        gain.gain.exponentialRampToValueAtTime(0.001, at + secs);
        osc.connect(gain).connect(ctx.destination);
        osc.start(at);
        osc.stop(at + secs);
      }
      at += secs;
    }
  } catch {
    return 'unsupported';
  }
  return ctx.state === 'suspended' ? 'blocked' : 'played';
}

// ------------------------------------------------------------------ voice prompts

interface SpeechLike {
  getVoices(): { lang: string }[];
  speak(u: unknown): void;
  cancel(): void;
}
type UtteranceCtor = new (text: string) => { lang: string };

const speechEnv = (): { synth: SpeechLike | null; Utterance: UtteranceCtor | null } => {
  if (typeof window === 'undefined') return { synth: null, Utterance: null };
  const w = window as Window & { SpeechSynthesisUtterance?: UtteranceCtor };
  return {
    synth: (window.speechSynthesis as unknown as SpeechLike) ?? null,
    Utterance: w.SpeechSynthesisUtterance ?? null,
  };
};

/** Pure: a voice for `locale` (exact, then the same language). */
export function voiceFor(voices: { lang: string }[], locale: string): { lang: string } | null {
  const want = locale.toLowerCase();
  const lang = want.split('-')[0];
  return (
    voices.find(v => v.lang.toLowerCase() === want) ??
    voices.find(v => v.lang.toLowerCase().split(/[-_]/)[0] === lang) ??
    null
  );
}

/** True when the browser can speak `locale`. */
export function canSpeak(locale: string, env = speechEnv()): boolean {
  return !!env.synth && !!env.Utterance && !!voiceFor(env.synth.getVoices(), locale);
}

/** Speaks `text` in `locale` when a voice exists. Returns whether it was spoken. */
export function speak(text: string, locale: string, env = speechEnv()): boolean {
  if (!env.synth || !env.Utterance) return false;
  const voice = voiceFor(env.synth.getVoices(), locale);
  if (!voice) return false;
  try {
    env.synth.cancel();
    const u = new env.Utterance(text);
    u.lang = voice.lang;
    env.synth.speak(u);
    return true;
  } catch {
    return false;
  }
}
