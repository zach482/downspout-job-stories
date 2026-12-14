import { waitForDisk } from "./disk";
import { getDb } from "./db";
import { seedIfEmpty } from "./seed";

let pending: Promise<void> | null = null;

export function ensureReady(): Promise<void> {
  if (!pending) {
    pending = (async () => {
      await waitForDisk();
      getDb();
      await seedIfEmpty();
    })().catch((error) => {
      pending = null;
      throw error;
    });
  }
  return pending;
}
