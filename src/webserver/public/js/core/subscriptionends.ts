// The end date the control panel gives a subscription: the last moment of the day picked, in the admin's own time.

/** The end (ms) of a day picked as "YYYY-MM-DD", local time: null for none, a day that does not exist, or one already over. */
export function subscriptionEnds(day: string, now = Date.now()): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!match) return null;
  const [year, month, date] = match.slice(1).map(Number);
  const end = new Date(year, month - 1, date, 23, 59, 59, 999);
  // (the 31st of February rolls on into March: not a day that was picked)
  if (end.getFullYear() !== year || end.getMonth() !== month - 1 || end.getDate() !== date) return null;
  const ends = end.getTime();
  return ends > now ? ends : null;
}
