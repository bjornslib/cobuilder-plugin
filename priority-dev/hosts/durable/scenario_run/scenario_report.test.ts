import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { loadWriteReport } from "../test_support/scenario_modules.ts";
import type { ScenarioResult } from "./scenario_types.ts";

// Slice 30, E11: writeReport writes <dir>/<name>.json and <dir>/<name>.md, and gives their paths. The markdown holds a table of the checks with ok or FAIL,
// the cost, the minutes, and the stop reason.

const RESULT: ScenarioResult = {
	name: "calc",
	passed: false,
	checks: [
		{ check: { fileExists: "calculator.py" }, ok: true, detail: "found calculator.py in job-1" },
		{ check: { toolCalled: "start_team_lead" }, ok: false, detail: "no tool-call entry named start_team_lead" },
	],
	costUsd: 0.42,
	minutes: 3.5,
	stopped: "timeout",
};

let dir: string;

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "scenario-report-test-"));
});

afterEach(async () => {
	await rm(dir, { recursive: true, force: true });
});

describe("writeReport", () => {
	it("writes the JSON and the markdown files, and gives their paths", async () => {
		const writeReport = await loadWriteReport();
		const paths = await writeReport(RESULT, dir);
		expect(paths).toEqual({ json: join(dir, "calc.json"), markdown: join(dir, "calc.md") });
		expect(existsSync(paths.json)).toBe(true);
		expect(existsSync(paths.markdown)).toBe(true);
		expect(JSON.parse(await readFile(paths.json, "utf8"))).toEqual(RESULT);
	});

	it("gives a markdown table row with ok or FAIL for each check", async () => {
		const writeReport = await loadWriteReport();
		const { markdown } = await writeReport(RESULT, dir);
		const text = await readFile(markdown, "utf8");
		const rowOf = (needle: string) => text.split("\n").find((line) => line.includes(needle)) ?? "";
		expect(rowOf("calculator.py")).toMatch(/\bok\b/);
		expect(rowOf("calculator.py")).not.toContain("FAIL");
		expect(rowOf("start_team_lead")).toContain("FAIL");
	});

	it("gives the cost, the minutes, and the stop reason in the markdown", async () => {
		const writeReport = await loadWriteReport();
		const { markdown } = await writeReport(RESULT, dir);
		const text = await readFile(markdown, "utf8");
		expect(text).toContain("0.42");
		expect(text).toContain("3.5");
		expect(text).toContain("timeout");
	});
});
