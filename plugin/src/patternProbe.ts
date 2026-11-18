// A quick self-test of a user regex against pathological inputs, to warn about catastrophic
// backtracking. Pure. JavaScript cannot interrupt a running regex, so this can only measure:
// it climbs a ladder of small inputs first and stops at the first sign of exponential growth.

/** A single match slower than this (ms) flags the pattern as slow. */
export const SLOW_MS = 30;

const LADDER = [16, 20, 24, 28];
const LONG = [100, 300, 1000];

/** Inputs that make nested quantifiers and loose term groups suffer, about `n` characters long. */
export function probesOf(n: number): string[] {
  return [
    "a".repeat(n) + "!",
    "**a** - ".repeat(Math.ceil(n / 8)),
    "**" + "a ".repeat(Math.ceil(n / 2)),
    "— ".repeat(Math.ceil(n / 2)),
    "**" + "a**".repeat(Math.ceil(n / 3)),
  ];
}

const clock = () => (typeof performance !== "undefined" ? performance.now() : Date.now());

function timeOf(re: RegExp, s: string, now: () => number): number {
  const t0 = now();
  try {
    re.exec(s);
  } catch {
    /* a failing regex is not slow */
  }
  return now() - t0;
}

/** True when some probe took more than SLOW_MS, or the time grew steeply on the small ladder. */
export function isSlow(re: RegExp, now: () => number = clock): boolean {
  for (let k = 0; k < probesOf(1).length; k++) {
    let prev = 0;
    for (const n of LADDER) {
      const t = timeOf(re, probesOf(n)[k], now);
      if (t > SLOW_MS || (t >= 2 && prev > 0 && t >= 6 * prev)) return true;
      prev = t;
    }
    if (LONG.some((n) => timeOf(re, probesOf(n)[k], now) > SLOW_MS)) return true;
  }
  return false;
}
