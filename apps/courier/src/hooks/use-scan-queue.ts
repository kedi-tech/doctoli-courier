import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';
import { useCallback, useEffect, useState } from 'react';

import { courierApi } from '@/api/client';
import { useSession } from '@/hooks/use-session';
import { createScanQueue } from '@/lib/scan-queue';
import { UserFacingError } from '@/lib/errors';
import type { Checkpoint, ScanAttempt, ScanRejection, ScanVerdict } from '@doctoli/domain/checkpoint';

/** One queue for the whole app, so every screen sees the same pending count. */
const queue = createScanQueue(AsyncStorage, courierApi);

const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());

export type RejectedScan = {
  /** The scan's identity: one refused scan is listed once, however often it is flushed. */
  key: string;
  orderId: string;
  courierId: string;
  reason: ScanRejection;
};

function scanKey(scan: ScanAttempt): string {
  return [scan.token.checkpoint, scan.token.orderId, scan.scannedByCourierId, scan.scannedAt.getTime()].join('|');
}

/** Refused offline scans, kept until the courier acknowledges them. */
let rejections: RejectedScan[] = [];

/** Sends only `ownerId`'s scans: another courier's session would get them refused. */
async function flush(ownerId: string): Promise<ScanVerdict[]> {
  const processed = await queue.flushDetailed(ownerId);
  for (const { scan, verdict } of processed) {
    if (verdict.ok) continue;
    const key = scanKey(scan);
    if (rejections.some((r) => r.key === key)) continue;
    rejections = [
      ...rejections,
      { key, orderId: scan.token.orderId, courierId: scan.scannedByCourierId, reason: verdict.reason },
    ];
  }
  notify();
  return processed.map((p) => p.verdict);
}

function acknowledge(orderId: string): void {
  rejections = rejections.filter((r) => r.orderId !== orderId);
  notify();
}

async function enqueue(attempt: ScanAttempt): Promise<void> {
  await queue.enqueue(attempt);
  notify();
}

export type SubmitOutcome = { kind: 'verdict'; verdict: ScanVerdict } | { kind: 'queued' };

/** Online: judged now. Offline (or the network fails): kept, with its original time and fix. */
export async function submitOrQueue(checkpoint: Checkpoint, attempt: ScanAttempt): Promise<SubmitOutcome> {
  const state = await NetInfo.fetch();
  if (state.isConnected !== false) {
    try {
      return { kind: 'verdict', verdict: await courierApi.submitScan(checkpoint, attempt) };
    } catch (e) {
      // A message written for the courier is a real answer, not a dead network.
      if (e instanceof UserFacingError) throw e;
    }
  }
  await enqueue(attempt);
  return { kind: 'queued' };
}

export function useScanQueue() {
  const { session } = useSession();
  const ownerId = session?.courierId;
  const [pending, setPending] = useState(0);
  const [rejected, setRejected] = useState<RejectedScan[]>([]);

  useEffect(() => {
    const sync = () => {
      setPending(ownerId ? queue.pending(ownerId) : 0);
      setRejected(rejections.filter((r) => r.courierId === ownerId));
    };
    sync();
    listeners.add(sync);
    void queue.ready.then(sync);
    return () => {
      listeners.delete(sync);
    };
  }, [ownerId]);

  // Connectivity coming back is the cue to send what was captured offline.
  // With no session there is nobody to send for.
  useEffect(() => {
    if (!ownerId) return;
    return NetInfo.addEventListener((state) => {
      if (state.isConnected && queue.pending(ownerId) > 0) void flush(ownerId).catch(() => undefined);
    });
  }, [ownerId]);

  const doFlush = useCallback(
    () => (ownerId ? flush(ownerId) : Promise.resolve<ScanVerdict[]>([])),
    [ownerId],
  );
  const doEnqueue = useCallback((attempt: ScanAttempt) => enqueue(attempt), []);

  return { pending, enqueue: doEnqueue, flush: doFlush, rejections: rejected, acknowledge };
}
