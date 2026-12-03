import { expect, test } from "bun:test";
import { liveWind, setLiveWeather } from "../webserver/public/js/core/liveweather.ts";

test("particles are blown by the weather the map shows now, and by nothing without one", () => {
  setLiveWeather({ name: "thunderstorm", wind_speed: 25, wind_direction: "right" });
  expect(liveWind()).toEqual({ mph: 25, direction: "right" });
  // the weather changes to a calm one: the wind stops
  setLiveWeather({ name: "clear", wind_speed: 0, wind_direction: "none" });
  expect(liveWind().mph).toBe(0);
  // indoors, or between maps
  setLiveWeather(null);
  expect(liveWind()).toEqual({ mph: 0, direction: null });
});
