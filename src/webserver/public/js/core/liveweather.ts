// The weather the player's map shows now, as the server last sent it (renderer.ts setWeatherData keeps it). Kept in a
// module of its own so the particle code can read it without importing the renderer.

let live: any = null;
let liveType: string | null = null;

export function setLiveWeather(data: any): void {
  live = data ?? null;
}

/** The kind of weather on the player's map now (renderer.ts setWeatherType keeps it), null for none. */
export function setLiveWeatherType(type: string | null): void {
  liveType = type;
}
export function liveWeatherType(): string | null {
  return liveType;
}

/** The wind that blows on the player's map now: its speed in mph and direction, none when there is no weather. */
export function liveWind(): { mph: number; direction: string | null } {
  const mph = Math.max(0, Number(live?.wind_speed) || 0);
  const direction = typeof live?.wind_direction === "string" ? live.wind_direction : null;
  return { mph, direction };
}
