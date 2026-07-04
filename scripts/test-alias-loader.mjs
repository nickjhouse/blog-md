// Module-resolution hook mapping the tsconfig "@/..." path alias to ./src for
// Node's test runner (tsconfig `paths` only affects the TypeScript compiler —
// Node's ESM resolver knows nothing about it). All aliased imports in the
// tested modules point at extensionless .ts files under src/, so appending
// ".ts" is sufficient.
export function resolve(specifier, context, nextResolve) {
  if (specifier.startsWith("@/")) {
    const url = new URL(`../src/${specifier.slice(2)}.ts`, import.meta.url);
    return nextResolve(url.href, context);
  }
  return nextResolve(specifier, context);
}
