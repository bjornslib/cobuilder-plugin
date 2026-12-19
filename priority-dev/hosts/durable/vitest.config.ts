// The root is the priority-dev folder, so that a test that loads a core module by a variable relative path (../../../core/...) resolves it.
// The tests are still only the tests of this host.
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// testTimeout: a test that starts a sandbox launch script or real git takes 1 to 2 s, and more than 5 s on a loaded machine.
export default defineConfig({ root: fileURLToPath(new URL("../..", import.meta.url)), test: { dir: fileURLToPath(new URL(".", import.meta.url)), testTimeout: 30_000 } });
