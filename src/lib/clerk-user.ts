import "server-only";
import { clerkClient } from "@clerk/nextjs/server";

/**
 * Cached, failure-tolerant access to a user's Clerk record.
 *
 * The app used to call Clerk's Backend API (`currentUser()`) on every signed-in
 * request. Clerk rate-limits that API; under load it answers 429, the call
 * threw, and the page or API route crashed with a 500. Everything the app
 * needs per request is already in the session token (who you are) or in our
 * own database (your profile, role and market), so Clerk is now consulted
 * only:
 *   - the first time an account is seen (to create its row), and
 *   - at most once a minute per account to pick up role / market changes made
 *     in the Clerk dashboard (e.g. granting or revoking admin).
 * If Clerk is slow, down or rate-limiting, the last known value is served.
 */
export interface ClerkUserLite {
  id: string;
  email: string;
  name: string;
  imageUrl?: string;
  meta: { role?: string; market?: string };
}

const TTL_MS = 60_000;
const MAX_ENTRIES = 5_000;
const cache = new Map<string, { at: number; user: ClerkUserLite }>();
const inflight = new Map<string, Promise<ClerkUserLite | null>>();

function remember(user: ClerkUserLite) {
  if (cache.size >= MAX_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (oldest) cache.delete(oldest);
  }
  cache.set(user.id, { at: Date.now(), user });
}

export async function getClerkUser(userId: string): Promise<ClerkUserLite | null> {
  const hit = cache.get(userId);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.user;

  // Collapse concurrent lookups for the same user into one request.
  const pending = inflight.get(userId);
  if (pending) return pending;

  const p = (async () => {
    try {
      const client = await clerkClient();
      const u = await client.users.getUser(userId);
      const user: ClerkUserLite = {
        id: u.id,
        email: u.emailAddresses[0]?.emailAddress ?? "",
        name:
          [u.firstName, u.lastName].filter(Boolean).join(" ") ||
          u.username ||
          "User",
        imageUrl: u.imageUrl,
        meta: (u.publicMetadata ?? {}) as ClerkUserLite["meta"],
      };
      remember(user);
      return user;
    } catch {
      // Stale-if-error: a rate limit or outage must not take the app down.
      return hit?.user ?? null;
    } finally {
      inflight.delete(userId);
    }
  })();
  inflight.set(userId, p);
  return p;
}

/**
 * Merge into a user's Clerk publicMetadata and keep the cache in step, so a
 * change the app itself makes (role promotion, home market) is visible on the
 * very next request instead of after the cache expires.
 */
export async function patchClerkMetadata(
  userId: string,
  patch: { role?: string; market?: string },
): Promise<void> {
  const client = await clerkClient();
  await client.users.updateUserMetadata(userId, { publicMetadata: patch });
  const hit = cache.get(userId);
  if (hit) hit.user = { ...hit.user, meta: { ...hit.user.meta, ...patch } };
}
