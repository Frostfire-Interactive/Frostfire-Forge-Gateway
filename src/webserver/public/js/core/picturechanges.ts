// The WebGL renderer (glworld) keeps a copy of each picture on the graphics card. A canvas does not say that it was drawn on,
// so one that is shown in the world is followed from then on: whatever draws on it, it is sent to the card again.

const MARKS = ["fill", "stroke", "fillRect", "clearRect", "strokeRect", "fillText", "strokeText", "drawImage", "putImageData"] as const;

type Followed = { changes: number };
const followed = new WeakMap<object, Followed>();

function follow(picture: object): Followed {
  const seen: Followed = { changes: 0 };
  followed.set(picture, seen);
  const ctx = (picture as Partial<HTMLCanvasElement>).getContext?.("2d") as any;
  if (ctx) for (const name of MARKS) {
    const draw = ctx[name] as ((...args: unknown[]) => unknown) | undefined;
    if (draw) ctx[name] = (...args: unknown[]) => { seen.changes++; return draw.apply(ctx, args); };
  }
  return seen;
}

/** How often a picture was drawn on since this was first asked. */
export const changesOf = (picture: object): number => (followed.get(picture) ?? follow(picture)).changes;
