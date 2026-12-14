"use client";

import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Link } from "@/i18n/routing";
import { AlertTriangle, RotateCw } from "lucide-react";

export default function MarketingError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  const isChunk = /ChunkLoadError|Loading chunk|dynamically imported module/i.test(
    error?.message ?? "",
  );

  return (
    <div className="min-h-[60vh] flex items-center justify-center p-6">
      <div className="max-w-md text-center">
        <div className="h-12 w-12 rounded-full bg-[#B7791F]/12 border border-[#B7791F]/30 grid place-items-center mx-auto">
          <AlertTriangle className="h-6 w-6 text-[#B7791F]" />
        </div>
        <h2 className="mt-4 text-base font-bold">Something went wrong</h2>
        <p className="mt-2 text-xs text-muted">
          {isChunk
            ? "The app was updated. A quick reload will fix it."
            : "A brief hiccup occurred. Please try again."}
        </p>
        <div className="mt-5 flex items-center justify-center gap-2">
          <Button
            variant="gold"
            size="md"
            onClick={() => (isChunk ? window.location.reload() : reset())}
          >
            <RotateCw className="h-3.5 w-3.5" />
            {isChunk ? "Reload" : "Try again"}
          </Button>
          <Button asChild variant="ghost" size="md">
            <Link href="/">Back to home</Link>
          </Button>
        </div>
      </div>
    </div>
  );
}
