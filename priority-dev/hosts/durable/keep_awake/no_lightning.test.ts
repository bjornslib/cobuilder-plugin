import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

// Slice 37 of priority-dev-board: the Durable host names no cloud. The guard of the machine holds those facts.

const DURABLE_DIR = join(import.meta.dirname, "..");
const SKIPPED_FOLDERS = ["node_modules", "scenario_run", "test_support", "fixtures"];
/** Product code. The run records (.md) and the pinned ssh host keys (known_hosts) are data, not code. */
const CODE = /\.(ts|js|mjs|sh|json|html|css)$/;

function productFiles(dir: string): string[] {
	return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
		const path = join(dir, entry.name);
		if (entry.isDirectory()) return SKIPPED_FOLDERS.includes(entry.name) ? [] : productFiles(path);
		return CODE.test(entry.name) && !entry.name.includes(".test.") ? [path] : [];
	});
}

describe("the Durable host", () => {
	it("holds no Lightning name in its product code", () => {
		const files = productFiles(DURABLE_DIR);
		expect(files.length, "the walk must find the product files").toBeGreaterThan(20);
		const offenders = files.filter((file) => /lightning/i.test(readFileSync(file, "utf8"))).map((file) => relative(DURABLE_DIR, file));
		expect(offenders).toEqual([]);
	});
});
