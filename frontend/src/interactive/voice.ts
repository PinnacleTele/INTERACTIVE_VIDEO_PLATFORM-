import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Spoken answers for quiz overlays, using the browser's Web Speech API
 * (Chrome, Edge, Safari). Browsers without it simply keep the tap-to-answer UI.
 */

type Recognition = {
  lang: string; interimResults: boolean; maxAlternatives: number; continuous: boolean;
  start(): void; abort(): void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
};

const Ctor = (): (new () => Recognition) | null => {
  const w = window as unknown as Record<string, unknown>;
  return (w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null) as (new () => Recognition) | null;
};

export const speechSupported = () => typeof window !== 'undefined' && !!Ctor();

const norm = (s: string) => ` ${s.toLowerCase().replace(/[^a-z0-9ऀ-ॿ ]+/g, ' ').replace(/\s+/g, ' ').trim()} `;

/**
 * Picks the answer a phrase refers to. Each answer matches on its own text and on its
 * comma-separated `keywords`; the longest phrase found wins, so "I am not satisfied"
 * picks "not satisfied" over "satisfied". Returns -1 when nothing matches.
 */
export function matchAnswer(heard: string[], answers: { text: string; keywords?: string }[]): number {
  let best = -1;
  let bestLen = 0;
  for (const h of heard) {
    const said = norm(h);
    answers.forEach((a, i) => {
      const phrases = [a.text, ...(a.keywords ?? '').split(',')].map(norm).filter((p) => p.trim());
      for (const p of phrases) if (said.includes(p) && p.length > bestLen) { best = i; bestLen = p.length; }
    });
  }
  return best;
}

const NUMBER_WORDS: Record<string, number> = {
  one: 1, two: 2, to: 2, too: 2, three: 3, four: 4, for: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
};

/** A rating from speech: "five", "I give it 4", "4 out of 5" -> first number in range. */
export function matchRating(heard: string[], max: number): number {
  for (const h of heard) {
    for (const w of norm(h).trim().split(' ')) {
      const n = /^\d+$/.test(w) ? Number(w) : NUMBER_WORDS[w];
      if (n && n >= 1 && n <= max) return n;
    }
  }
  return 0;
}

export type ListenState = 'idle' | 'listening' | 'heard' | 'nomatch' | 'error' | 'unsupported';

/**
 * Listens once and hands every alternative transcript to `onHeard`, which returns
 * whether it understood them. Stops when the component unmounts.
 */
export function useSpeechAnswer(lang: string, onHeard: (alternatives: string[]) => boolean) {
  const [state, setState] = useState<ListenState>(speechSupported() ? 'idle' : 'unsupported');
  const [heard, setHeard] = useState('');
  const rec = useRef<Recognition | null>(null);
  const cb = useRef(onHeard);
  cb.current = onHeard;

  const stop = useCallback(() => { rec.current?.abort(); rec.current = null; }, []);

  const listen = useCallback(() => {
    const C = Ctor();
    if (!C) { setState('unsupported'); return; }
    stop();
    const r = new C();
    r.lang = lang; r.interimResults = false; r.maxAlternatives = 5; r.continuous = false;
    let got = false;
    r.onresult = (e) => {
      const alts = Array.from(e.results[0] ?? []).map((x) => x.transcript);
      got = true;
      setHeard(alts[0] ?? '');
      setState(cb.current(alts) ? 'heard' : 'nomatch');
    };
    r.onerror = (e) => { got = true; setState(e.error === 'no-speech' ? 'nomatch' : 'error'); };
    r.onend = () => { if (!got) setState((s) => (s === 'listening' ? 'idle' : s)); rec.current = null; };
    rec.current = r;
    try { r.start(); setState('listening'); } catch { setState('error'); }
  }, [lang, stop]);

  useEffect(() => stop, [stop]);
  return { state, heard, listen, stop };
}
