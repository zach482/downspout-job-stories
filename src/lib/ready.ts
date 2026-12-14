import { dropDraftsBeyondLimit, reconcileRedownloads, trimDraftPhotoExtras, waitForEmergency } from "./disk";
import { getDb } from "./db";
import { seedIfEmpty } from "./seed";
import { syncJobLimit } from "./sync";

let pending: Promise<void> | null = null;

export function ensureReady(): Promise<void> {
  if (!pending) {
    pending = (async () => {
      await waitForEmergency();
      getDb();
      await seedIfEmpty();
      reconcileRedownloads();
      if (process.env.NODE_ENV !== "test") {
        void (async () => {
          dropDraftsBeyondLimit(syncJobLimit());
          if (process.env.XAI_API_KEY?.trim()) {
            const { pruneDraftPhotoLibrary } = await import("./pairing");
            let guard = 0;
            while (guard < 2000) {
              const result = await pruneDraftPhotoLibrary({ limit: 4 });
              guard += 1;
              if (result.jobs === 0) break;
              await new Promise((resolve) => setTimeout(resolve, 800));
            }
          } else {
            trimDraftPhotoExtras();
          }
        })();
      }
    })().catch((error) => {
      pending = null;
      throw error;
    });
  }
  return pending;
}
