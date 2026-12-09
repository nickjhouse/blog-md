"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { SignOutButton } from "./SignOutButton";
import { ThemeToggle } from "./ThemeToggle";
import { useSession } from "./SessionProvider";

export function SiteNav({
  brandIconUrl,
  brandIconDarkUrl,
  siteName,
}: {
  brandIconUrl: string;
  /** Dark-mode mark, or null to use brandIconUrl in both themes. */
  brandIconDarkUrl: string | null;
  siteName: string;
}) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);

  // Escape closes the mobile menu and returns focus to the toggle — expected
  // disclosure behavior for keyboard users.
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      menuButtonRef.current?.focus();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  // Per-user nav is client-driven (from /api/me) so the server render carries no
  // auth state and is cache-safe. Server + pre-hydration → the logged-out shell
  // (session is null until the client fetch resolves), then it swaps to the
  // signed-in links. Anonymous visitors — whom we cache for — see correct nav
  // immediately; signed-in users see a brief swap on full loads only.
  const { session, loading } = useSession();

  const links = (
    <>
      <Link prefetch={false} href="/search" className="hover:underline" onClick={close}>
        Search
      </Link>
      {session?.isAuthor ? (
        <>
          <Link prefetch={false} href="/admin" className="hover:underline" onClick={close}>
            {session.isAdmin ? "Admin" : "My posts"}
          </Link>
          <Link prefetch={false} href="/admin/new" className="hover:underline" onClick={close}>
            New post
          </Link>
        </>
      ) : null}
      {session ? (
        <>
          <Link prefetch={false} href="/bookmarks" className="hover:underline" onClick={close}>
            Saved
          </Link>
          <Link
            prefetch={false}
            href="/account"
            className="text-(--muted) hover:underline"
            onClick={close}
          >
            {session.displayName ?? "Account"}
          </Link>
          <SignOutButton />
        </>
      ) : loading ? (
        // Placeholder while /api/me resolves: signed-in users on a full load
        // otherwise see "Sign in" flash before their links swap in.
        <span
          className="inline-block h-4 w-14 animate-pulse rounded-sm bg-(--hover)"
          aria-hidden="true"
        />
      ) : (
        <Link prefetch={false} href="/login" className="hover:underline" onClick={close}>
          Sign in
        </Link>
      )}
    </>
  );

  return (
    <nav aria-label="Main" className="mx-auto max-w-3xl px-4">
      <div className="flex items-center justify-between py-4">
        <Link
          prefetch={false}
          href="/"
          className="flex items-center gap-2 whitespace-nowrap font-serif text-xl font-semibold tracking-tight"
        >
          {brandIconDarkUrl ? (
            // Light/dark pair, same mechanism as post image pairs: the
            // themed-light/themed-dark classes hide the off-theme one (keyed on
            // <html class="dark">, set before paint), so it swaps instantly on
            // toggle. Both are lazy so the hidden one doesn't download up
            // front; ThemeManager warms it once the page is idle, so the first
            // toggle doesn't flash.
            <>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={brandIconUrl}
                alt=""
                width={32}
                height={32}
                loading="lazy"
                className="themed-light shrink-0 -translate-y-px"
              />
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={brandIconDarkUrl}
                alt=""
                width={32}
                height={32}
                loading="lazy"
                className="themed-dark shrink-0 -translate-y-px"
              />
            </>
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={brandIconUrl}
              alt=""
              width={32}
              height={32}
              className="shrink-0 -translate-y-px"
            />
          )}
          {siteName}
        </Link>

        {/* Desktop nav */}
        <div className="hidden items-center gap-4 text-sm sm:flex">
          {links}
          <ThemeToggle />
        </div>

        {/* Mobile: theme toggle + menu button */}
        <div className="flex items-center gap-4 sm:hidden">
          <ThemeToggle />
          <button
            ref={menuButtonRef}
            type="button"
            onClick={() => setOpen((o) => !o)}
            aria-label="Toggle menu"
            aria-expanded={open}
            aria-controls="mobile-menu"
          >
          <svg
            width="22"
            height="22"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            aria-hidden="true"
          >
            {open ? (
              <>
                <line x1="6" y1="6" x2="18" y2="18" />
                <line x1="6" y1="18" x2="18" y2="6" />
              </>
            ) : (
              <>
                <line x1="3" y1="6" x2="21" y2="6" />
                <line x1="3" y1="12" x2="21" y2="12" />
                <line x1="3" y1="18" x2="21" y2="18" />
              </>
            )}
            </svg>
          </button>
        </div>
      </div>

      {/* Mobile menu panel */}
      {open ? (
        <div
          id="mobile-menu"
          className="flex flex-col items-start gap-3 border-t border-(--border) pb-4 pt-3 text-sm sm:hidden"
        >
          {links}
        </div>
      ) : null}
    </nav>
  );
}
