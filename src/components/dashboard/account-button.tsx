"use client";

import { useEffect, useState } from "react";
import { UserButton } from "@clerk/nextjs";

/**
 * Clerk's account button, mounted only AFTER hydration.
 *
 * Clerk's prebuilt components change their markup the instant clerk-js is
 * ready. On a fast connection that can happen while React is still hydrating
 * the page, so the button's HTML no longer matches what the server sent and
 * React throws a hydration error (and re-renders the header). It showed up on
 * a few percent of dashboard page loads, production builds only.
 *
 * Rendering a same-sized placeholder on the server and during hydration, and
 * the real button after mount, removes the race without any layout shift.
 */
export function AccountButton() {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  if (!mounted) {
    return (
      <span
        aria-hidden
        className="inline-block h-8 w-10 rounded-full bg-[#F4F4F6] ring-1 ring-[#8136B2]/30"
      />
    );
  }
  return (
    <UserButton
      appearance={{
        elements: {
          avatarBox: "h-8 w-10 ring-1 ring-[#8136B2]/30",
        },
      }}
    />
  );
}
