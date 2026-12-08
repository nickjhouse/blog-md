// Pure helpers for the Google sign-in gate (see google-signin.ts). Kept free
// of Supabase imports so it is unit-testable and safe in client bundles.

export type GoogleProviderState = "enabled" | "disabled" | "unknown";

/**
 * Pure decision: hide when the admin turned it off or Supabase says Google is
 * off. Otherwise (toggle on or no saved choice, and Google enabled or not
 * checkable) show it.
 */
export function decideGoogleSignIn(
  setting: boolean | null,
  provider: GoogleProviderState,
): boolean {
  if (setting === false) return false;
  if (provider === "disabled") return false;
  return true;
}
