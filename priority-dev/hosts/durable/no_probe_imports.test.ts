import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const DURABLE_DIR = dirname(fileURLToPath(import.meta.url));
// Matches the specifier of an import, a re-export, or a dynamic import.
const SPECIFIER = /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)["']([^"']*)["']/g;

/** The production sources of the host: every .ts file except tests, scenario_run/, and installed packages. */
function productionSources(): string[] {
	return readdirSync(DURABLE_DIR, { recursive: true, encoding: "utf8" }).filter(
		(path) => path.endsWith(".ts") && !path.endsWith(".test.ts") && !path.startsWith("scenario_run/") && !path.includes("node_modules"),
	);
}

describe("the durable host's production code", () => {
	it("imports nothing from probes/", () => {
		const sources = productionSources();
		expect(sources.length).toBeGreaterThan(0);
		const offenders = sources.flatMap((path) =>
			[...readFileSync(join(DURABLE_DIR, path), "utf8").matchAll(SPECIFIER)]
				.map((match) => match[1] ?? "")
				.filter((specifier) => /(?:^|\/)probes\//.test(specifier))
				.map((specifier) => `${path} -> ${specifier}`),
		);
		expect(offenders).toEqual([]);
	});
});
