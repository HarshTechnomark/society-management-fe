import { describe, expect, it, vi } from 'vitest';
import { canSpeak, playTone, speak, toneSeconds, TONES, voiceFor } from './sound';

function fakeCtx(state = 'running') {
  const oscs: { frequency: { value: number }; start: ReturnType<typeof vi.fn> }[] = [];
  const ctx = {
    state,
    currentTime: 0,
    destination: {},
    resume: vi.fn(async () => undefined),
    createOscillator: () => {
      const o = {
        type: 'sine',
        frequency: { value: 0 },
        connect: (n: unknown) => n,
        start: vi.fn(),
        stop: vi.fn(),
      };
      oscs.push(o);
      return o;
    },
    createGain: () => ({
      gain: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() },
      connect: (n: unknown) => n,
    }),
  };
  return { ctx: ctx as unknown as AudioContext, oscs };
}

describe('tones (BR-27-58, BR-27-61)', () => {
  it('three short generated tones, under 1 second each', () => {
    for (const k of Object.keys(TONES) as (keyof typeof TONES)[]) expect(toneSeconds(k)).toBeLessThan(1);
  });

  it('plays the notes (pauses skipped); blocked when the context stays suspended; unsupported without audio', () => {
    const ok = fakeCtx();
    expect(playTone('alert', ok.ctx)).toBe('played');
    expect(ok.oscs.map(o => o.frequency.value)).toEqual([880, 880, 880]);
    const blocked = fakeCtx('suspended');
    expect(playTone('approved', blocked.ctx)).toBe('blocked');
    expect((blocked.ctx as unknown as { resume: ReturnType<typeof vi.fn> }).resume).toHaveBeenCalled();
    expect(playTone('denied', null)).toBe('unsupported');
  });
});

describe('voice prompts', () => {
  const env = (langs: string[]) => {
    const synth = { getVoices: () => langs.map(lang => ({ lang })), speak: vi.fn(), cancel: vi.fn() };
    class Utterance {
      lang = '';
      constructor(public text: string) {}
    }
    return { synth, Utterance };
  };

  it('finds a voice by exact locale, then by language', () => {
    expect(voiceFor([{ lang: 'hi_IN' }, { lang: 'en-US' }], 'en-IN')).toEqual({ lang: 'en-US' });
    expect(voiceFor([{ lang: 'mr-IN' }], 'mr-IN')).toEqual({ lang: 'mr-IN' });
    expect(voiceFor([{ lang: 'en-US' }], 'gu-IN')).toBeNull();
  });

  it('speaks only when a voice for the language exists', () => {
    const e = env(['hi-IN']);
    expect(canSpeak('hi-IN', e)).toBe(true);
    expect(speak('स्वीकृत', 'hi-IN', e)).toBe(true);
    expect(e.synth.speak).toHaveBeenCalledWith(expect.objectContaining({ text: 'स्वीकृत', lang: 'hi-IN' }));
    expect(speak('Approved', 'gu-IN', e)).toBe(false);
    expect(canSpeak('en-IN', { synth: null, Utterance: null })).toBe(false);
  });
});
