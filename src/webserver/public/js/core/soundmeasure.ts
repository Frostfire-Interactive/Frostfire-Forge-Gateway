// How loud a sound is and where it begins and ends, for audio.ts. A long recording has tens of millions of samples: they are
// read a few milliseconds at a time, so that no frame waits for them.

export interface Measured {
  /** the highest sample, 0 to 1 */
  peak: number;
  /** the root of the mean square of all samples */
  rms: number;
  /** the first and the last sample that can be heard; `last` is below `first` when none can */
  first: number;
  last: number;
}

/** What is quieter than this share of the peak counts as silence. */
const SILENT = 0.002;
/** So many samples are read between two looks at the clock. */
const BLOCK = 1 << 16;
/** So long, in ms, the samples are read before what waits gets its turn. */
const TURN = 2;

/** Lets everything else that waits have its turn, the next frame too. (After scheduler.yield() the work goes on before the frame is
 *  drawn: all its parts together hold the frame up as one long one does.) */
export function turn(scheduler = (globalThis as any).scheduler): Promise<void> {
  return typeof scheduler?.postTask === "function" ? scheduler.postTask(() => {}, { priority: "background" }) : new Promise((done) => setTimeout(done, 0));
}

export async function measure(channels: readonly Float32Array[], pause: () => Promise<void> = () => turn(), clock: () => number = () => performance.now()): Promise<Measured> {
  let peak = 0, sum = 0, all = 0, since = clock();
  for (const samples of channels) {
    all += samples.length;
    for (let from = 0; from < samples.length; from += BLOCK) {
      const to = Math.min(samples.length, from + BLOCK);
      for (let i = from; i < to; i++) {
        const v = samples[i]!;
        if (v > peak) peak = v;
        else if (-v > peak) peak = -v;
        sum += v * v;
      }
      if (clock() - since < TURN) continue;
      await pause();
      since = clock();
    }
  }
  let first = Infinity, last = -1;
  const least = peak * SILENT;
  if (peak > 0) for (const samples of channels) {
    for (let i = 0; i < samples.length && i < first; i++) if (Math.abs(samples[i]!) > least) { first = i; break; }
    for (let i = samples.length - 1; i > last; i--) if (Math.abs(samples[i]!) > least) { last = i; break; }
  }
  return { peak, rms: Math.sqrt(sum / Math.max(1, all)), first, last };
}
