import log from "../modules/logger";
import path from "node:path";
import { GuardError, type TransactionStatement } from "./sqltransaction";
import { retryDeadlocks } from "./deadlock.ts";

export { GuardError, type TransactionStatement };

const WORKER_POOL_SIZE = 4;
const workerPool: Worker[] = [];
const pendingQueries = new Map<string, { resolve: (value: any) => void; reject: (error: any) => void }>();
let nextWorkerId = 0;
let queryIdCounter = 0;
let workersReady = 0;

async function initializeWorkerPool(): Promise<void> {
  log.info("Initializing database worker pool...");
  const workerPath = path.join(import.meta.dir, "sqldatabase.worker.ts");

  return new Promise((resolve, reject) => {
    const initTimeout = setTimeout(() => {
      reject(new Error("Worker pool initialization timeout"));
    }, 60000);

    for (let i = 0; i < WORKER_POOL_SIZE; i++) {
      const worker = new Worker(workerPath);

      worker.onmessage = (event: MessageEvent) => {
        const { type, id, result, error, guard } = event.data;

        if (type === 'ready') {
          workersReady++;
          if (workersReady === WORKER_POOL_SIZE) {
            clearTimeout(initTimeout);
            log.success(`Database worker pool initialized with ${WORKER_POOL_SIZE} workers`);
            resolve();
          }
          return;
        }

        if (type === 'error') {
          clearTimeout(initTimeout);
          reject(new Error(error));
          return;
        }

        const pending = pendingQueries.get(id);
        if (pending) {
          pendingQueries.delete(id);
          if (typeof guard === "number") {
            pending.reject(new GuardError(guard));
          } else if (error) {
            pending.reject(new Error(error));
          } else {
            pending.resolve(result);
          }
        }
      };

      worker.onerror = (error) => {
        log.error(`Database worker error: ${error.message}`);
        clearTimeout(initTimeout);
        reject(error);
      };

      workerPool.push(worker);
    }
  });
}

await initializeWorkerPool();

function getNextWorker(): Worker {
  const worker = workerPool[nextWorkerId];
  nextWorkerId = (nextWorkerId + 1) % WORKER_POOL_SIZE;
  return worker;
}

/** Hands `work` to the next worker and waits for its answer. */
function ask<T>(work: { sql: string; values: any[] } | { transaction: TransactionStatement[] }): Promise<T> {
  return new Promise((resolve, reject) => {
    const queryId = `query_${++queryIdCounter}_${Date.now()}`;
    const worker = getNextWorker();

    const timeout = setTimeout(() => {
      pendingQueries.delete(queryId);
      reject(new Error('Query timeout after 30 seconds'));
    }, 30000);

    pendingQueries.set(queryId, {
      resolve: (value: any) => {
        clearTimeout(timeout);
        resolve(value);
      },
      reject: (error: any) => {
        clearTimeout(timeout);
        reject(error);
      }
    });

    worker.postMessage({ id: queryId, ...work });
  });
}

export default async function query<T>(sql: string, values?: any[]): Promise<T[]> {
  return ask<T[]>({ sql, values: values || [] });
}

export async function transaction(statements: TransactionStatement[]): Promise<any[]> {
  if (statements.length === 0) return [];
  // A deadlock's victim was rolled back whole: it is run again (controllers/deadlock.ts).
  return retryDeadlocks(() => ask<any[]>({ transaction: statements }));
}
