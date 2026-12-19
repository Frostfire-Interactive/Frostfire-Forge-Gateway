import { expect, test } from "bun:test";
import { DEADLOCK_RETRIES, isDeadlock, retryDeadlocks } from "./deadlock";

const deadlock = () => new Error("Deadlock found when trying to get lock; try restarting transaction");
const noWait = async () => {};

test("isDeadlock knows MySQL's deadlock by its message, code or number, and nothing else", () => {
  expect(isDeadlock(deadlock())).toBe(true);
  expect(isDeadlock({ code: "ER_LOCK_DEADLOCK" })).toBe(true);
  expect(isDeadlock({ errno: 1213 })).toBe(true);
  expect(isDeadlock(new Error("Duplicate entry 'x' for key 'accounts.username'"))).toBe(false);
  expect(isDeadlock(new Error("Lock wait timeout exceeded; try restarting transaction"))).toBe(false);
  expect(isDeadlock(null)).toBe(false);
});

test("a deadlocked run is run again until it goes through", async () => {
  let runs = 0;
  const result = await retryDeadlocks(async () => {
    runs++;
    if (runs < 3) throw deadlock();
    return "ok";
  }, DEADLOCK_RETRIES, noWait);
  expect(result).toBe("ok");
  expect(runs).toBe(3);
});

test("a run that keeps deadlocking gives the error up after the retries", async () => {
  let runs = 0;
  await expect(retryDeadlocks(async () => { runs++; throw deadlock(); }, 2, noWait)).rejects.toThrow("Deadlock found");
  expect(runs).toBe(3);
});

test("any other error is not run again", async () => {
  let runs = 0;
  await expect(retryDeadlocks(async () => { runs++; throw new Error("Duplicate entry"); }, 3, noWait)).rejects.toThrow("Duplicate entry");
  expect(runs).toBe(1);
});

test("each retry waits, up to twice as long as the one before", async () => {
  const waits: number[] = [];
  let runs = 0;
  await retryDeadlocks(async () => { if (++runs <= 3) throw deadlock(); }, 3, async (ms) => { waits.push(ms); });
  expect(waits.length).toBe(3);
  waits.forEach((ms, i) => {
    expect(ms).toBeGreaterThanOrEqual(0);
    expect(ms).toBeLessThan(25 * 2 ** i);
  });
});
