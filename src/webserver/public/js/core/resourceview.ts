/** The most that is still shown as pips; more is a bar. */
export const MOST_PIPS = 10;

export interface ResourceView {
  name: string;
  text: string;
  color: string;
  /** Each pip, full or not; null when it is a bar. */
  pips: boolean[] | null;
  /** How full a bar is, 0 to 1. */
  share: number;
}

/** What a RESOURCE packet shows, or null when there is nothing to show. */
export function resourceView(data: any): ResourceView | null {
  const max = Math.trunc(Number(data?.max));
  if (!data || !(max > 0)) return null;
  const value = Math.min(max, Math.max(0, Math.floor(Number(data.value) || 0)));
  return {
    name: String(data.name ?? ""),
    text: `${value} / ${max}`,
    color: typeof data.color === "string" && /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(data.color) ? data.color : "#fff1da",
    pips: max > MOST_PIPS ? null : Array.from({ length: max }, (_, i) => i < value),
    share: value / max,
  };
}
