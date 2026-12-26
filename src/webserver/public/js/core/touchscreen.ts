/** Whether the device is worked by touch. The question is asked many times a frame: the browser's answer is kept, and stays up to date by itself. */
let query: MediaQueryList | null | undefined;
export const isTouchScreen = (): boolean => (query ??= typeof window !== "undefined" ? window.matchMedia?.("(hover: none) and (pointer: coarse)") ?? null : null)?.matches ?? false;
