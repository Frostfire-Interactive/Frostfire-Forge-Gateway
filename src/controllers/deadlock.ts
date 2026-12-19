/**
 * MySQL picks one transaction of a deadlock and rolls it back whole ("Deadlock found when trying to get lock; try
 * restarting transaction"). Such a transaction changed nothing, so it is run again: sign-ups made at the same moment
 * (the benchmark's processes provisioning guests together) otherwise fail.
 */

/** How many times a transaction rolled back by a deadlock is run again before its error is given up. */
export const DEADLOCK_RETRIES = 3;

/** The longest first wait before a retry, in ms; each retry waits up to twice as long as the one before. */
const FIRST_WAIT_MS = 25;

/** Whether `error` is MySQL's deadlock (ER_LOCK_DEADLOCK, 1213), whose transaction was rolled back whole. */
export function isDeadlock(error: unknown): boolean {
  const e = error as { code?: unknown; errno?: unknown; message?: unknown } | null;
  if (e && (e.code === "ER_LOCK_DEADLOCK" || e.errno === 1213)) return true;
  return /Deadlock found when trying to get lock|ER_LOCK_DEADLOCK/.test(String(e?.message ?? error));
}

/** Runs `run`, and again (after a short random wait) while it fails by a deadlock, at most `retries` more times. */
export async function retryDeadlocks<T>(
  run: () => Promise<T>,
  retries: number = DEADLOCK_RETRIES,
  wait: (ms: number) => Promise<unknown> = (ms) => Bun.sleep(ms),
): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await run();
    } catch (error) {
      if (attempt >= retries || !isDeadlock(error)) throw error;
      // Random, so the transactions that met do not meet again.
      await wait(Math.random() * FIRST_WAIT_MS * 2 ** attempt);
    }
  }
}
