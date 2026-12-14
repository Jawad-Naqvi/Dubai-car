"use client";

import { useEffect, useState, useCallback } from "react";
import { useAuth } from "@clerk/nextjs";
import { DEFAULT_MARKET, MARKET_COOKIE, isMarketCode } from "@/lib/market";

const BASE_KEY = "dxb:saved";

/**
 * Signed-out picks are kept PER MARKET so a car picked in one market never
 * shows up (priced in the wrong currency) in another. The default market keeps
 * the original un-suffixed key, so existing UAE users keep their data; every
 * other market gets `dxb:saved:<code>`. The market is read from the cookie at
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
const EVENT = "dxb:saved-changed";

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

/** Broadcast the current id set so every SaveButton/instance stays in sync. */
function broadcast(ids: string[]) {
  window.dispatchEvent(new CustomEvent(EVENT, { detail: { ids } }));
}

/**
 * Saved listings.
 *  - Signed in  → persisted to the user's account (DB) via /api/saved, so saves
 *    follow them across devices. Any local (signed-out) saves are merged in on
 *    first login, then localStorage is cleared.
 *  - Signed out → localStorage, so saving still works before sign-up.
 */
export function useSavedListings() {
  const { isLoaded, isSignedIn } = useAuth();
  const [ids, setIds] = useState<string[]>([]);

  // Initial load + cross-instance sync.
  useEffect(() => {
    if (!isLoaded) return;
    let cancelled = false;

    if (isSignedIn) {
      (async () => {
        try {
          // One-time migration: fold any local saves into the account.
          const local = read();
          if (local.length) {
            await fetch("/api/saved", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ merge: local }),
            });
            writeLocal([]);
          }
          const res = await fetch("/api/saved");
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
      const next = has ? ids.filter((x) => x !== id) : [...ids, id];
      setIds(next);

      if (isSignedIn) {
        // Optimistic; persist to the account (best-effort, idempotent server-side).
        if (has) {
          fetch(`/api/saved?listingId=${encodeURIComponent(id)}`, {
            method: "DELETE",
          }).catch(() => {});
        } else {
          fetch("/api/saved", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ listingId: id }),
          }).catch(() => {});
        }
      } else {
        writeLocal(next);
      }
      broadcast(next);
    },
    [ids, isSignedIn],
  );

  const isSaved = useCallback((id: string) => ids.includes(id), [ids]);

  return { ids, count: ids.length, toggle, isSaved };
}
