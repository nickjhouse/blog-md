import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { SignUpForm } from "@/components/SignUpForm";
import { GoogleButton } from "@/components/GoogleButton";
import { AuthDivider } from "@/components/AuthDivider";
import { showGoogleSignIn } from "@/lib/google-signin";

export const metadata: Metadata = { title: "Create account" };

// Reads the Google sign-in toggle live, so it must stay dynamic.
export const dynamic = "force-dynamic";

export default async function SignUpPage() {
  const google = await showGoogleSignIn();
  return (
    <section className="max-w-sm">
      <h1 className="text-2xl font-bold">Create account</h1>
      <p className="mt-2 text-sm text-black/60 dark:text-white/60">
        Sign up to comment on posts. Already have an account?{" "}
        <Link prefetch={false} href="/login" className="underline">
          Sign in
        </Link>
        .
      </p>
      <SignUpForm />
      <Suspense>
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
