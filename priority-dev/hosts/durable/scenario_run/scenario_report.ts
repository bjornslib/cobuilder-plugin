// The report of one scenario run: `<name>.json` with the result as it is, and `<name>.md` with the checks as a table, the cost, the minutes, and the stop reason.
// It takes the result after runScenario has removed the vault values, so it writes no secret.

import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { ScenarioResult } from "./scenario_types.ts";

/** A table cell on one line: a pipe is escaped, and a line break is a space. */
const cell = (text: string) => text.replaceAll("|", "\\|").replaceAll("\n", " ");

function markdownOf(result: ScenarioResult): string {
	const rows = result.checks.map((item) => `| \`${cell(JSON.stringify(item.check))}\` | ${item.ok ? "ok" : "FAIL"} | ${cell(item.detail)} |`);
	const error = result.error === undefined ? [] : [`- Error: ${cell(result.error)}`];
	return [
		`# Scenario ${result.name}`,
		"",
		`- Passed: ${result.passed ? "yes" : "no"}`,
		`- Stopped: ${result.stopped}`,
		`- Cost: $${result.costUsd.toFixed(2)}`,
		`- Minutes: ${result.minutes.toFixed(1)}`,
		...error,
		"",
		"| Check | Result | Detail |",
		"|---|---|---|",
		...rows,
		"",
	].join("\n");
}

/** Write the JSON and the markdown of `result` into `dir`, and give both paths. */
export async function writeReport(result: ScenarioResult, dir: string): Promise<{ json: string; markdown: string }> {
	await mkdir(dir, { recursive: true });
	const json = join(dir, `${result.name}.json`);
	const markdown = join(dir, `${result.name}.md`);
	await writeFile(json, `${JSON.stringify(result, null, 2)}\n`);
	await writeFile(markdown, markdownOf(result));
	return { json, markdown };
}
