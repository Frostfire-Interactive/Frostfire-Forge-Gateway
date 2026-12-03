// Thunderstorm helpers with no browser state: the swell of the storm, the light of a flash, and how late
// and loud its thunder is. weather.ts draws them.

/**
 * How hard the storm is blowing now, 0 (a lull) to 1 (a squall), from the time in seconds. Three slow, unrelated waves, so a
 * squall comes and goes about every minute without ever repeating: the rain, the cloud shadows and the gloom follow it.
 */
export function stormSwell(seconds: number): number {
  const t = seconds;
  const v = Math.sin(t * 0.083) * 0.5 + Math.sin(t * 0.051 + 1.7) * 0.3 + Math.sin(t * 0.137 + 4.1) * 0.2;
  const s = (v + 1) / 2;
  // eased, so the lulls and the squalls last and the moments between them pass
  return s * s * (3 - 2 * s);
}

/** One stroke of a flash: when it lights (performance.now() ms), how bright (0 to 1) and how fast it dies away (ms). */
export interface FlashPulse { at: number; peak: number; decay: number }

/**
 * The strokes of one flash, from `now`. A strike is a bright stroke and one to three return strokes through the same
 * channel, a tenth of a second or so apart, each a little weaker; a far flash is one soft, slower glow behind the clouds.
 */
export function flashPulses(now: number, strength: number, far: boolean, random: () => number = Math.random): FlashPulse[] {
  if (far) return [{ at: now, peak: strength, decay: 180 + random() * 120 }];
  const pulses: FlashPulse[] = [{ at: now, peak: strength, decay: 55 }];
  const returns = 1 + Math.floor(random() * 3);
  let at = now;
  for (let i = 0; i < returns; i++) {
    at += 60 + random() * 90;
    pulses.push({ at, peak: strength * (0.55 + random() * 0.4), decay: 45 + random() * 40 });
  }
  return pulses;
}

/** How bright the flash is at `now`, 0 to 1: each stroke lights at once and dies away; the brightest one shows. */
export function flashLevel(pulses: readonly FlashPulse[], now: number): number {
  let level = 0;
  for (const p of pulses) {
    if (now < p.at) continue;
    level = Math.max(level, p.peak * Math.exp(-(now - p.at) / p.decay));
  }
  return level;
}

/** When the last stroke of a flash has died away (performance.now() ms). */
export function flashEnd(pulses: readonly FlashPulse[]): number {
  let end = 0;
  for (const p of pulses) end = Math.max(end, p.at + p.decay * 5);
  return end;
}

/** How far a strike is heard from (world px) before its thunder is as faint as it gets, and how long sound takes per px. */
export const THUNDER_FAR = 3000;
const THUNDER_PX_PER_SECOND = 1100;

/** How late (seconds) and how loud (0 to 1 of the sound's volume) the thunder of a strike `distance` world px away is. */
export function thunderFor(distance: number): { delay: number; volume: number } {
  const d = Math.max(0, distance);
  return {
    delay: Math.min(4, 0.15 + d / THUNDER_PX_PER_SECOND),
    volume: 1 - 0.6 * Math.min(1, d / THUNDER_FAR),
  };
}
