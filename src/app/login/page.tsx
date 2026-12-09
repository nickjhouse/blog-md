import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { LoginForm } from "@/components/LoginForm";
import { GoogleButton } from "@/components/GoogleButton";
import { AuthDivider } from "@/components/AuthDivider";
import { showGoogleSignIn } from "@/lib/google-signin";

export const metadata: Metadata = {
  title: "Sign in",
};

// Reads the Google sign-in toggle live, so it must stay dynamic.
export const dynamic = "force-dynamic";

export default async function LoginPage() {
  const google = await showGoogleSignIn();
  return (
    <section className="max-w-sm">
      <h1 className="text-2xl font-bold">Sign in</h1>
      <p className="mt-2 text-sm text-black/60 dark:text-white/60">
        New here?{" "}
        <Link prefetch={false} href="/signup" className="underline">
          Create an account
        </Link>{" "}
        to comment.
      </p>
      <Suspense>
        <LoginForm />
        {google ? (
          <>
            <AuthDivider />
            <GoogleButton />
          </>
        ) : null}
      </Suspense>
    </section>
  );
}
