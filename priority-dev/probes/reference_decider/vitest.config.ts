// The root is the priority-dev folder, so that a test that loads a host module by a variable relative path (../../../hosts/...) resolves it.
// The tests are still only the tests of this probe.
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({ root: fileURLToPath(new URL("../..", import.meta.url)), test: { dir: fileURLToPath(new URL(".", import.meta.url)) } });
