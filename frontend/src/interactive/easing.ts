export type EaseFn = (t: number) => number;

const p = (n: number) => ({
  in: (t: number) => t ** n,
  out: (t: number) => 1 - (1 - t) ** n,
  inOut: (t: number) => (t < 0.5 ? 2 ** (n - 1) * t ** n : 1 - (-2 * t + 2) ** n / 2),
});

export const EASES: Record<string, EaseFn> = {
  linear: (t) => t,
  hold: (t) => (t < 1 ? 0 : 1),
  ease: (t) => p(2).inOut(t),
  easeIn: p(2).in, easeOut: p(2).out, easeInOut: p(2).inOut,
  gentleOut: (t) => 1 - (1 - t) ** 1.5,
  power1In: p(1.5).in, power1Out: p(1.5).out, power1InOut: p(1.5).inOut,
  power2In: p(2).in, power2Out: p(2).out, power2InOut: p(2).inOut,
  power3In: p(3).in, power3Out: p(3).out, power3InOut: p(3).inOut,
  power4In: p(4).in, power4Out: p(4).out, power4InOut: p(4).inOut,
  sineIn: (t) => 1 - Math.cos((t * Math.PI) / 2),
  sineOut: (t) => Math.sin((t * Math.PI) / 2),
  sineInOut: (t) => -(Math.cos(Math.PI * t) - 1) / 2,
  expoIn: (t) => (t === 0 ? 0 : 2 ** (10 * t - 10)),
  expoOut: (t) => (t === 1 ? 1 : 1 - 2 ** (-10 * t)),
  expoInOut: (t) => (t === 0 ? 0 : t === 1 ? 1 : t < 0.5 ? 2 ** (20 * t - 10) / 2 : (2 - 2 ** (-20 * t + 10)) / 2),
  backOut: (t) => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * (t - 1) ** 3 + c1 * (t - 1) ** 2; },
  elasticOut: (t) => (t === 0 || t === 1 ? t : 2 ** (-10 * t) * Math.sin((t * 10 - 0.75) * ((2 * Math.PI) / 3)) + 1),
  bounceOut: (t) => {
    const n1 = 7.5625, d1 = 2.75;
    if (t < 1 / d1) return n1 * t * t;
    if (t < 2 / d1) return n1 * (t -= 1.5 / d1) * t + 0.75;
    if (t < 2.5 / d1) return n1 * (t -= 2.25 / d1) * t + 0.9375;
    return n1 * (t -= 2.625 / d1) * t + 0.984375;
  },
};

export const ease = (name: string | undefined, t: number) => (EASES[name ?? 'linear'] ?? EASES.linear)(Math.min(1, Math.max(0, t)));
export const EASE_NAMES = Object.keys(EASES);
