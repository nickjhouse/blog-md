"use client";

import Link from "next/link";
import { useEffect } from "react";

// Themed error boundary. Renders inside the root layout (nav + footer +
// <main>), so — like not-found.tsx — this is just the page body and inherits
// the site's fonts, colors, and theme overrides. Without it, any thrown
// error showed Next's unstyled default screen with no recovery path.
// (Server-side errors are separately reported via instrumentation.ts.)
export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // Surface in the browser console for debugging; the digest correlates
    // with the server-side log entry for server component errors.
    console.error(error);
  }, [error]);

  return (
    <div className="flex flex-col items-center py-16 text-center">
      <p className="font-serif text-6xl font-bold tracking-tight text-(--accent)">
        Oops
      </p>
      <h1 className="mt-4 font-serif text-3xl font-bold tracking-tight">
        Something went wrong
      </h1>
      <p className="mt-3 max-w-md text-(--muted)">
        An unexpected error occurred. It’s been logged — trying again often
        fixes it.
      </p>
      {error.digest ? (
        <p className="mt-2 text-xs text-(--muted)">Error ID: {error.digest}</p>
      ) : null}
      <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
        <button
          type="button"
          onClick={reset}
          className="rounded-md bg-(--button-bg) px-4 py-2 text-sm font-medium text-(--button-fg)"
        >
          Try again
        </button>
        <Link
          prefetch={false}
          href="/"
          className="rounded-md border border-(--border-strong) px-4 py-2 text-sm hover:bg-(--hover)"
        >
          Back to home
        </Link>
      </div>
    </div>
  );
}
