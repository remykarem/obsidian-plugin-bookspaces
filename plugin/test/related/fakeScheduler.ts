// A scheduler the test drives by hand: callbacks wait until `step` or `drain` runs them.
import { vi } from "vitest";

export function fakeScheduler() {
  const queue: { cb: () => void; delay: number }[] = [];
  const schedule = (cb: () => void, delay: number) => void queue.push({ cb, delay });
  /** Run the oldest waiting callback and let the promises it started settle. */
  const step = async (): Promise<boolean> => {
    const next = queue.shift();
    if (!next) return false;
    next.cb();
    await vi.advanceTimersByTimeAsync(0);
    return true;
  };
  const drain = async (max = 500): Promise<number> => {
    let n = 0;
    while (n < max && (await step())) n++;
    return n;
  };
  return { schedule, step, drain, queue };
}
