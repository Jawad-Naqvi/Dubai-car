"use client";

import { useEffect, useState, useSyncExternalStore } from "react";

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

const subscribeNever = () => () => {};

/**
 * False on the server and during hydration, true afterwards. Use it to hold
 * back anything that depends on the viewer's clock, timezone or locale, so the
 * first browser render matches the server's HTML exactly.
 */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    subscribeNever,
    () => true,
    () => false,
  );
}

/** "just now" / "5m ago" / "3h ago" / "2d ago" (or "5m" when compact). */
export function formatTimeAgo(iso: string, compact = false): string {
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return "";
  const m = Math.floor((Date.now() - t) / 60000);
  const suffix = compact ? "" : " ago";
  if (m < 1) return compact ? "now" : "just now";
  if (m < 60) return `${m}m${suffix}`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h${suffix}`;
  return `${Math.floor(h / 24)}d${suffix}`;
}

/**
 * Relative time that is safe to server-render. The text depends on the clock,
 * so the server and the browser can disagree by a minute; it is therefore
 * filled in only after hydration.
 */
export function TimeAgo({ iso, compact }: { iso: string; compact?: boolean }) {
  const hydrated = useHydrated();
  return <>{hydrated ? formatTimeAgo(iso, compact) : ""}</>;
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
