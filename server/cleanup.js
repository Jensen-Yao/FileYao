import {
  deleteTransfer,
  findExpiredTransferCodes,
  listTransferObjectKeys,
} from './database.js';
import { storage } from './storage.js';

let cleanupRunning = false;

export async function cleanupExpiredTransfers() {
  if (cleanupRunning) return;
  cleanupRunning = true;

  try {
    for (const code of findExpiredTransferCodes()) {
      const objectKeys = listTransferObjectKeys(code);
      const results = await Promise.allSettled(objectKeys.map((key) => storage.delete(key)));
      const failed = results.find((result) => result.status === 'rejected');
      if (failed) {
        console.error(`Failed to clean transfer ${code}:`, failed.reason);
        continue;
      }
      deleteTransfer(code);
    }
  } finally {
    cleanupRunning = false;
  }
}

export function startCleanupWorker() {
  cleanupExpiredTransfers().catch(console.error);
  const timer = setInterval(() => cleanupExpiredTransfers().catch(console.error), 15 * 60 * 1000);
  timer.unref();
}
