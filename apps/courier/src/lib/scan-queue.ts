import { queueScan, type QueuedScan, type ScanAttempt, type ScanVerdict } from '@doctoli/domain/checkpoint';
import type { CourierApi } from '@doctoli/domain/contract';

export const SCAN_QUEUE_KEY = 'doctoli.courier.scanQueue';

export type ScanQueueStorage = {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
};

export type ScanQueue = {
  /** Resolves once the persisted queue has been read back. */
  ready: Promise<void>;
  /** Scans held on the device; with `ownerId`, only that courier's. */
  pending(ownerId?: string): number;
  enqueue(attempt: ScanAttempt): Promise<void>;
  /**
   * Sends everything pending. Resolves to one verdict per flushed scan, in
   * queue order. Rejected scans are processed items: they leave the queue and
   * their rejection is returned, never retried. Only `ownerId`'s scans are
   * sent: another courier's scans stay queued untouched, since a different
   * session would have them refused and lose them. Throws, keeping every item,
   * when the sync itself fails.
   */
  flush(ownerId: string): Promise<ScanVerdict[]>;
  /** Same as `flush`, with each verdict paired to the scan it judged. */
  flushDetailed(ownerId: string): Promise<ProcessedScan[]>;
};

export type ProcessedScan = { scan: QueuedScan; verdict: ScanVerdict };

/** JSON turns Dates into strings; the domain and the API need real Dates. */
function revive(raw: unknown): QueuedScan[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((entry): QueuedScan[] => {
    try {
      const scan = entry as QueuedScan;
      return [
        {
          ...scan,
          scannedAt: new Date(scan.scannedAt),
          queuedAt: new Date(scan.queuedAt),
          token: {
            ...scan.token,
            ...(scan.token.expiresAt ? { expiresAt: new Date(scan.token.expiresAt) } : {}),
          },
        },
      ];
    } catch {
      return [];
    }
  });
}

export function createScanQueue(
  storage: ScanQueueStorage,
  api: Pick<CourierApi, 'syncQueuedScans'>,
): ScanQueue {
  let items: QueuedScan[] = [];
  let flushing: { ownerId: string; promise: Promise<ProcessedScan[]> } | undefined;

  const persist = () => storage.setItem(SCAN_QUEUE_KEY, JSON.stringify(items));

  const ready = storage
    .getItem(SCAN_QUEUE_KEY)
    .then((stored) => {
      const restored = stored ? revive(JSON.parse(stored)) : [];
      // Anything enqueued before the read finished stays after the restored ones.
      items = [...restored, ...items];
    })
    .catch(() => undefined);

  async function runFlush(ownerId: string): Promise<ProcessedScan[]> {
    await ready;
    const batch = items.filter((item) => item.scannedByCourierId === ownerId);
    if (batch.length === 0) return [];
    const verdicts = await api.syncQueuedScans(batch);
    // Remove exactly what was sent; scans enqueued meanwhile stay queued.
    items = items.filter((item) => !batch.includes(item));
    await persist();
    return batch.map((scan, i) => ({ scan, verdict: verdicts[i] }));
  }

  async function flushDetailed(ownerId: string): Promise<ProcessedScan[]> {
    // One flush at a time: two concurrent syncs would send the same scans twice.
    while (flushing && flushing.ownerId !== ownerId) {
      await flushing.promise.catch(() => undefined);
    }
    if (flushing) return flushing.promise;
    const promise = runFlush(ownerId).finally(() => {
      flushing = undefined;
    });
    flushing = { ownerId, promise };
    return promise;
  }

  return {
    ready,
    pending: (ownerId) =>
      ownerId === undefined ? items.length : items.filter((i) => i.scannedByCourierId === ownerId).length,
    async enqueue(attempt) {
      await ready;
      items = [...items, queueScan(attempt)];
      await persist();
    },
    flush: async (ownerId) => (await flushDetailed(ownerId)).map((p) => p.verdict),
    flushDetailed,
  };
}
