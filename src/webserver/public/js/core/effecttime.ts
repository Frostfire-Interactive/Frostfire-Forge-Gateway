/** Effects as they arrive, each with when it ends on this computer's clock: never, for a permanent one. */
export function withEndTimes(effects: any[], now: number, particlesOf: (particles: unknown) => any[] = (particles) => particles as any[]): any[] {
  return effects.map((e) => ({
    ...e,
    ...(e?.particles ? { particles: particlesOf(e.particles) } : {}),
    endTime: isPermanent(e) ? Infinity : now + (Number(e?.remaining) || 0) * 1000,
  }));
}

export const isPermanent = (effect: any): boolean => effect?.permanent === true;

/** The lines an effect's own description takes in its tooltip. */
export const descriptionLines = (description: unknown): string[] =>
  (Array.isArray(description) ? description : [description]).filter((line): line is string => typeof line === "string" && line.length > 0);
