"use client";

import { useEffect, useRef } from "react";
import { useSearchParams } from "next/navigation";
import { toast } from "sonner";

const MESSAGES: Record<string, { ok: boolean; text: string }> = {
  "fee=paid": {
    ok: true,
    text: "Payment received — your listing is now with our review team.",
  },
  "fee=cancelled": {
    ok: false,
    text: "Payment was not completed. Your listing is saved as a draft — open it and publish to pay when you're ready.",
  },
  "checkout=success": {
    ok: true,
    text: "Payment received — your new plan is being activated. It can take a moment to show here.",
  },
  "checkout=cancelled": {
    ok: false,
    text: "Checkout was cancelled. Your plan has not changed.",
  },
};

/**
 * Tells the seller what happened when the payment provider sends them back
 * (?fee=paid|cancelled on My listings, ?checkout=success|cancelled on Billing),
 * then removes the marker from the address bar so a refresh doesn't repeat it.
 */
export function PaymentReturnNotice() {
  const params = useSearchParams();
  const shown = useRef(false);

  useEffect(() => {
    if (shown.current) return;
    for (const key of ["fee", "checkout"]) {
      const value = params.get(key);
      const msg = value ? MESSAGES[`${key}=${value}`] : undefined;
      if (!msg) continue;
      shown.current = true;
      if (msg.ok) toast.success(msg.text, { duration: 8000 });
      else toast.message(msg.text, { duration: 8000 });
      const url = new URL(window.location.href);
      url.searchParams.delete(key);
      window.history.replaceState(null, "", url.pathname + url.search + url.hash);
      break;
    }
  }, [params]);

  return null;
}
