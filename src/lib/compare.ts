"use client";

import { useEffect, useState, useCallback } from "react";
import { useAuth } from "@clerk/nextjs";
import { DEFAULT_MARKET, MARKET_COOKIE, isMarketCode } from "@/lib/market";
import { toast } from "sonner";

const BASE_KEY = "dxb:compare";

/**
 * Signed-out picks are kept PER MARKET so a car picked in one market never
 * shows up (priced in the wrong currency) in another. The default market keeps
 * the original un-suffixed key, so existing UAE users keep their data; every
 * other market gets `dxb:compare:<code>`. The market is read from the cookie at
 * call time, so a market switch (which is a full navigation) is always honoured.
 */
function storageKey(): string {
  let code: string = DEFAULT_MARKET;
  if (typeof document !== "undefined") {
    const m = document.cookie.match(
      new RegExp(`(?:^|; )${MARKET_COOKIE}=([^;]*)`),
    );
    let v: string | null = null;
    try {
      v = m ? decodeURIComponent(m[1]) : null;
    } catch {
      v = null;
    }
    if (isMarketCode(v)) code = v;
  }
  return code === DEFAULT_MARKET ? BASE_KEY : `${BASE_KEY}:${code}`;
}
const EVENT = "dxb:compare-changed";
export const MAX_COMPARE = 3;

function read(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(storageKey());
    return raw ? (JSON.parse(raw) as string[]) : [];
  } catch {
    return [];
  }
}

function writeLocal(ids: string[]) {
  try {
    localStorage.setItem(storageKey(), JSON.stringify(ids));
  } catch {
    // Storage unavailable (private mode / quota) — keep the in-memory state.
  }
}

/** Broadcast so every compare button / tray instance stays in sync. */
function broadcast(ids: string[]) {
  window.dispatchEvent(new CustomEvent(EVENT, { detail: { ids } }));
}

/**
 * Compare tray.
 *  - Signed in  → persisted to the user's account (DB) via /api/compare, so the
 *    tray follows them across devices. Any local (signed-out) picks are merged
 *    in on first login, then localStorage is cleared.
 *  - Signed out → localStorage, so comparing still works before sign-up.
 */
export function useCompare() {
  const { isLoaded, isSignedIn } = useAuth();
  const [ids, setIds] = useState<string[]>([]);

  useEffect(() => {
    if (!isLoaded) return;
    let cancelled = false;

    if (isSignedIn) {
      (async () => {
        try {
          const local = read();
          if (local.length) {
            await fetch("/api/compare", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ merge: local }),
            });
            writeLocal([]);
          }
          const res = await fetch("/api/compare");
          const data = await res.json().catch(() => ({ ids: [] }));
          if (!cancelled) setIds(data.ids ?? []);
        } catch {
          if (!cancelled) setIds([]);
        }
      })();
    } else {
      setIds(read());
    }

    const sync = (e: Event) => {
      // Cross-tab `storage` events fire for every key (incl. another market's
      // list) — only react to the active market's key (null = storage cleared).
      if (e instanceof StorageEvent && e.key !== null && e.key !== storageKey()) return;
      const detail = (e as CustomEvent).detail as { ids?: string[] } | undefined;
      if (detail?.ids) setIds(detail.ids);
      else if (!isSignedIn) setIds(read());
    };
    window.addEventListener(EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      cancelled = true;
      window.removeEventListener(EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, [isLoaded, isSignedIn]);

  const toggle = useCallback(
    (id: string) => {
      const has = ids.includes(id);
      if (!has && ids.length >= MAX_COMPARE) {
        toast.error(`You can compare up to ${MAX_COMPARE} cars.`);
        return;
      }
      const next = has ? ids.filter((x) => x !== id) : [...ids, id];
      setIds(next);
      broadcast(next);
      if (!has) toast.success("Added to compare");

      if (isSignedIn) {
        if (has) {
          fetch(`/api/compare?listingId=${encodeURIComponent(id)}`, {
            method: "DELETE",
          }).catch(() => {});
        } else {
          fetch("/api/compare", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ listingId: id }),
          }).catch(() => {});
        }
      } else {
        writeLocal(next);
      }
    },
    [ids, isSignedIn],
  );

  const clear = useCallback(() => {
    setIds([]);
    broadcast([]);
    if (isSignedIn) {
      fetch("/api/compare?all=1", { method: "DELETE" }).catch(() => {});
    } else {
      writeLocal([]);
    }
  }, [isSignedIn]);

  const isComparing = useCallback((id: string) => ids.includes(id), [ids]);

  return { ids, count: ids.length, toggle, clear, isComparing };
}
