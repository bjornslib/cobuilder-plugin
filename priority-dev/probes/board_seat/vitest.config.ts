import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// The tests import the Pi extension, which sits above this workspace. Vite resolves a `../` import against its root, so the root is priority-dev.
export default defineConfig({
	root: fileURLToPath(new URL("../..", import.meta.url)),
	test: { dir: fileURLToPath(new URL(".", import.meta.url)) },
});
