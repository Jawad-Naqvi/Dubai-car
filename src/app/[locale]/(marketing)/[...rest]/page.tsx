import { notFound } from "next/navigation";

/**
 * Catch-all for unknown URLs under a locale. Without it Next serves its bare
 * built-in 404 for unmatched routes; calling notFound() here renders the
 * branded `[locale]/not-found.tsx` (with a working "Back to home" link).
 */
export default function CatchAllNotFound() {
  notFound();
}
