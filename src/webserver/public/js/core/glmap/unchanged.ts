// Every call to WebGL is sent on to another process, also one that sets what is set already. A frame of the map asks for about
// a thousand settings, of which a tenth are new: only those are sent.

type Call = (...args: any[]) => unknown;

/** Makes `gl` leave out calls that would change nothing. Its uniforms, textures and programs must be set through it alone. */
export function skipUnchanged(gl: WebGL2RenderingContext): void {
  const own = gl as unknown as Record<string, Call>;
  const wrap = (name: string, make: (call: Call) => Call) => { own[name] = make(own[name]!.bind(gl)); };

  // (a program keeps its uniforms while others are used)
  const values = new WeakMap<object, unknown[]>();
  for (const name of ["uniform1i", "uniform1f", "uniform2i", "uniform2f", "uniform4f"]) wrap(name, (call) => (at: object | null, ...now: unknown[]) => {
    if (!at) return;
    const was = values.get(at);
    if (was && was.length === now.length && was.every((v, i) => v === now[i])) return;
    values.set(at, now);
    call(at, ...now);
  });
  for (const name of ["uniform1iv", "uniform1fv", "uniform4fv"]) wrap(name, (call) => (at: object | null, list: ArrayLike<number>) => {
    if (!at) return;
    const was = values.get(at);
    if (was && was.length === list.length && was.every((v, i) => v === list[i])) return;
    values.set(at, Array.from(list));
    call(at, list);
  });

  let unit: number = gl.TEXTURE0;
  const bound = new Map<number, Map<number, unknown>>();
  wrap("activeTexture", (call) => (to: number) => {
    if (to === unit) return;
    call(unit = to);
  });
  wrap("bindTexture", (call) => (target: number, texture: unknown) => {
    let here = bound.get(unit);
    if (!here) bound.set(unit, (here = new Map()));
    if (here.get(target) === texture) return;
    here.set(target, texture);
    call(target, texture);
  });
  // (a deleted texture is bound nowhere anymore)
  wrap("deleteTexture", (call) => (texture: unknown) => {
    for (const here of bound.values()) for (const [target, it] of here) if (it === texture) here.delete(target);
    call(texture);
  });

  let program: unknown, shape: unknown;
  wrap("useProgram", (call) => (to: unknown) => { if (to !== program) call(program = to); });
  wrap("bindVertexArray", (call) => (to: unknown) => { if (to !== shape) call(shape = to); });
  // (a new context has nothing set)
  forget.set(gl, () => { unit = gl.TEXTURE0; bound.clear(); program = shape = undefined; });
}

const forget = new WeakMap<object, () => void>();
/** To be called when the context was lost and is back. */
export const forgetSettings = (gl: WebGL2RenderingContext): void => forget.get(gl)?.();
