"use client";

import { useEffect, useState } from "react";

/**
 * A date/time in the VIEWER's own locale and timezone, without a hydration
 * mismatch.
 *
 * `new Date(x).toLocaleString()` inside a server-rendered client component
 * produces one string on the server (server locale + timezone) and a different
 * one in the browser, which makes React throw a hydration error and re-render
 * the whole tree. This renders a stable, timezone-free date first and swaps in
 * the local form after mount.
 */
export function LocalTime({
  iso,
  withTime = true,
  className,
}: {
  iso: string;
  withTime?: boolean;
  className?: string;
}) {
  const stable = stableDate(iso);
  const [text, setText] = useState(stable);
  useEffect(() => {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return;
    setText(
      withTime
        ? d.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })
        : d.toLocaleDateString(undefined, { dateStyle: "medium" }),
    );
  }, [iso, withTime]);
  return (
    <time dateTime={iso} className={className}>
      {text}
    </time>
  );
}

/** "14 Dec 2026" in UTC — identical on the server and in every browser. */
export function stableDate(iso: string, opts: { year?: boolean } = {}): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    ...(opts.year === false ? {} : { year: "numeric" }),
    timeZone: "UTC",
  });
}
