// Accessibility settings read by the effects that honour them. Read from the Settings checkbox itself, found when asked, so
// pages without the game's settings menu (the editors) see them off.

/** Epilepsy mode (Settings): no lightning flashes or other strobing; strong screen flashes are softened. */
export function epilepsyMode(): boolean {
  if (typeof document === "undefined") return false;
  return (document.getElementById("epilepsy-checkbox") as HTMLInputElement | null)?.checked === true;
}

/** How strong a cutscene's screen flash may be in Epilepsy mode, as a share of its own strength. */
export const EPILEPSY_FLASH_SHARE = 0.2;
