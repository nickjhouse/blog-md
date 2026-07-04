// Entry point for `npm test` (see the --import flag in package.json).
// Registers the "@/..." alias resolver for Node's test runner and verifies the
// Node version supports native TypeScript type stripping.
import { register } from "node:module";

const [maj, min] = process.versions.node.split(".").map(Number);
if (maj < 22 || (maj === 22 && min < 6)) {
  console.error(
    `Tests run TypeScript directly via Node's type stripping, which needs ` +
      `Node >= 22.6 — you have ${process.version}. (CI pins Node 22.)`,
  );
  process.exit(1);
}

register("./test-alias-loader.mjs", import.meta.url);
