import { describe, expect, it } from "vitest";
import { loadJudgeRunLog } from "./test_support/remote_modules.ts";

const at = (second: number) => `2026-12-12T09:00:${String(second).padStart(2, "0")}.000Z`;
const line = (second: number, text: string) => `${at(second)} ${text}`;

const SHELL_OK = line(1, "shell tool result: exit=0 stdout=lightning-box");
const EDIT_OK = line(2, "file edit read back: path=/tmp/probe/hello.txt matches=true");
const DROP = line(3, "link drop: killed ssh pid 4242 while sleep 60 ran");
const GONE = line(40, "remote sleep after link drop: gone after 31 s");
const STILL = line(70, "remote sleep after link drop: still running after 45 s");

describe("judgeRunLog, the verdict of one probe run", () => {
	it("reads a full run in which the daemon killed the sleep after the link drop", async () => {
		const judgeRunLog = await loadJudgeRunLog();
		expect(judgeRunLog([SHELL_OK, EDIT_OK, DROP, GONE])).toEqual({
			shellToolRan: true,
			fileEdited: true,
			linkDropOutcome: "killed",
			linkDropSeconds: 31,
		});
	});

	it("reads a run in which the sleep survived the link drop", async () => {
		const judgeRunLog = await loadJudgeRunLog();
		expect(judgeRunLog([SHELL_OK, EDIT_OK, DROP, STILL])).toEqual({
			shellToolRan: true,
			fileEdited: true,
			linkDropOutcome: "survived",
			linkDropSeconds: 45,
		});
	});

	it("keeps a fractional number of seconds", async () => {
		const judgeRunLog = await loadJudgeRunLog();
		const verdict = judgeRunLog([DROP, line(40, "remote sleep after link drop: gone after 12.4 s")]);
		expect(verdict.linkDropSeconds).toBe(12.4);
	});

	it("says not_observed for an empty log", async () => {
		const judgeRunLog = await loadJudgeRunLog();
		expect(judgeRunLog([])).toEqual({
			shellToolRan: false,
			fileEdited: false,
			linkDropOutcome: "not_observed",
			linkDropSeconds: null,
		});
	});

	it("says not_observed when the link dropped but no line reads the sleep afterwards", async () => {
		const judgeRunLog = await loadJudgeRunLog();
		const verdict = judgeRunLog([SHELL_OK, EDIT_OK, DROP]);
		expect(verdict.linkDropOutcome).toBe("not_observed");
		expect(verdict.linkDropSeconds).toBeNull();
	});

	it("says not_observed when a sleep line has no link drop before it", async () => {
		const judgeRunLog = await loadJudgeRunLog();
		const verdict = judgeRunLog([SHELL_OK, EDIT_OK, GONE]);
		expect(verdict.linkDropOutcome).toBe("not_observed");
		expect(verdict.linkDropSeconds).toBeNull();
	});

	it("does not count a shell tool that exited with a failure", async () => {
		const judgeRunLog = await loadJudgeRunLog();
		const verdict = judgeRunLog([line(1, "shell tool result: exit=127 stdout="), EDIT_OK]);
		expect(verdict.shellToolRan).toBe(false);
		expect(verdict.fileEdited).toBe(true);
	});

	it("does not count a file edit whose read back differs", async () => {
		const judgeRunLog = await loadJudgeRunLog();
		const verdict = judgeRunLog([SHELL_OK, line(2, "file edit read back: path=/tmp/probe/hello.txt matches=false")]);
		expect(verdict.fileEdited).toBe(false);
		expect(verdict.shellToolRan).toBe(true);
	});

	it("ignores lines that it does not know", async () => {
		const judgeRunLog = await loadJudgeRunLog();
		const noise = [line(0, "probe started: machine=lightning"), "ExperimentalWarning: something", "", line(5, "poll sees nothing")];
		expect(judgeRunLog([...noise, SHELL_OK, ...noise, EDIT_OK, DROP, ...noise, GONE])).toEqual({
			shellToolRan: true,
			fileEdited: true,
			linkDropOutcome: "killed",
			linkDropSeconds: 31,
		});
	});
});
