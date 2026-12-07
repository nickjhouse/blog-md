// Module-resolution hook mapping the tsconfig "@/..." path alias to ./src for
// Node's test runner (tsconfig `paths` only affects the TypeScript compiler —
// Node's ESM resolver knows nothing about it). All aliased imports in the
// tested modules point at extensionless .ts files under src/, so appending
// ".ts" is sufficient.
import { existsSync } from "node:fs";

// "@site-config-local" mirrors the tsconfig paths fallback: the gitignored
// site.config.local.ts when present, else the empty default.
const LOCAL_CONFIG = new URL("../src/lib/site.config.local.ts", import.meta.url);
const LOCAL_CONFIG_DEFAULT = new URL(
  "../src/lib/site-config-local-default.ts",
  import.meta.url,
);

export function resolve(specifier, context, nextResolve) {
  if (specifier === "@site-config-local") {
    const url = existsSync(LOCAL_CONFIG) ? LOCAL_CONFIG : LOCAL_CONFIG_DEFAULT;
    return nextResolve(url.href, context);
  }
  if (specifier.startsWith("@/")) {
    const url = new URL(`../src/${specifier.slice(2)}.ts`, import.meta.url);
    return nextResolve(url.href, context);
  }
  return nextResolve(specifier, context);
}
