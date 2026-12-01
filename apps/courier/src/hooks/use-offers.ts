import * as Location from 'expo-location';
import { useCallback, useEffect, useRef, useState } from 'react';

import { courierApi, subscribeToMockChanges } from '@/api/client';
import { userMessage } from '@/lib/errors';
import { sortOffersBySoonestExpiry } from '@/lib/offers';
import type { CourierMissionOffer, CourierOrderView, GeoPoint, PublicOrderId } from '@doctoli/domain/dto';

/** Where a courier is assumed to be when the device cannot say. */
export const CONAKRY_CENTRE: GeoPoint = { latitude: 9.5092, longitude: -13.7122 };

export const LOCATION_FALLBACK_NOTICE = 'Position indisponible : centre de Conakry utilisé.';

const POLL_MS = 5000;

/** How long to wait for a GPS fix before going online from the city centre. */
export const LOCATION_TIMEOUT_MS = 8000;

export async function resolveLocation(): Promise<{ point: GeoPoint; fallback: boolean }> {
  const fallback = { point: CONAKRY_CENTRE, fallback: true };
  try {
    const permission = await Location.requestForegroundPermissionsAsync();
    if (permission.status !== 'granted') return fallback;
    // A fix can take minutes indoors; the courier should not wait on it.
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), LOCATION_TIMEOUT_MS);
    });
    const position = await Promise.race([Location.getCurrentPositionAsync({}), timeout]);
    clearTimeout(timer);
    if (!position) return fallback;
    return {
      point: { latitude: position.coords.latitude, longitude: position.coords.longitude },
      fallback: false,
    };
  } catch {
    return fallback;
  }
}

type Lists = { offers: CourierMissionOffer[]; missions: CourierOrderView[] };

async function fetchLists(online: boolean): Promise<Lists> {
  const [open, mine] = await Promise.all([
    online ? courierApi.listOffers() : Promise.resolve([]),
    courierApi.listMissions(),
  ]);
  return { offers: sortOffersBySoonestExpiry(open.filter(isOffer)), missions: mine };
}

function isOffer(view: CourierOrderView): view is CourierMissionOffer {
  return view.stage === 'offered';
}

/** Online state, open offers and the courier's accepted missions, kept fresh. */
export function useOffers() {
  const [online, setOnline] = useState(false);
  const [offers, setOffers] = useState<CourierMissionOffer[]>([]);
  const [missions, setMissions] = useState<CourierOrderView[]>([]);
  const [notice, setNotice] = useState<string>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  // Written only by the toggle below, read by `refresh` outside render.
  const onlineRef = useRef(online);

  const refresh = useCallback(async () => {
    try {
      const lists = await fetchLists(onlineRef.current);
      setOffers(lists.offers);
      setMissions(lists.missions);
    } catch (e) {
      setError(userMessage(e));
    }
  }, []);

  // Owned by the effect: re-runs when the courier goes on or offline, polls
  // while online, and drops any response that lands after cleanup.
  useEffect(() => {
    let live = true;
    const load = () => {
      fetchLists(online).then(
        (lists) => {
          if (!live) return;
          setOffers(lists.offers);
          setMissions(lists.missions);
        },
        (e: unknown) => {
          if (live) setError(userMessage(e));
        },
      );
    };
    load();
    const unsubscribe = subscribeToMockChanges(load);
    const timer = online ? setInterval(load, POLL_MS) : undefined;
    return () => {
      live = false;
      unsubscribe();
      if (timer) clearInterval(timer);
    };
  }, [online]);

  const setOnlineState = useCallback(
    async (next: boolean) => {
      if (busy) return;
      setBusy(true);
      setError(undefined);
      try {
        if (next) {
          const { point, fallback } = await resolveLocation();
          setNotice(fallback ? LOCATION_FALLBACK_NOTICE : undefined);
          await courierApi.goOnline(point);
          onlineRef.current = true;
          setOnline(true);
        } else {
          await courierApi.goOffline();
          onlineRef.current = false;
          setOnline(false);
          setNotice(undefined);
        }
        await refresh();
      } catch (e) {
        setError(userMessage(e));
      } finally {
        setBusy(false);
      }
    },
    [busy, refresh],
  );

  const act = useCallback(
    async (run: () => Promise<unknown>) => {
      setError(undefined);
      try {
        await run();
      } catch (e) {
        setError(userMessage(e));
      }
      await refresh();
    },
    [refresh],
  );

  const accept = useCallback((id: PublicOrderId) => act(() => courierApi.acceptOffer(id)), [act]);
  const decline = useCallback((id: PublicOrderId) => act(() => courierApi.declineOffer(id)), [act]);

  return { online, offers, missions, notice, error, busy, setOnline: setOnlineState, accept, decline };
}
