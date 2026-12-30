// The done check of a repo job: the engineer's command on the committed work, with the test and script files of the base (openrig-borrowings E8).
import { readFileSync } from "node:fs";
import { posix } from "node:path";
import type { ProcessPort } from "../../../core/host_ports.ts";
import { checkArgv } from "./check_sandbox.ts";

/** The machine of the team leads and what a check sandbox reads besides the job. */
export type CheckSetting = { ports: ProcessPort; nvmDir: string; readOnly: string[] };

/** The test and script files of the base that the work had changed or deleted. */
export type CheckOutcome = { changed: string[] };

/** The check of one stop of a team lead. A `running` check has no changed file yet. */
export type CheckResult = CheckOutcome & { leafId: string; state: "running" | "met" | "not met" };

/** What the host shows of the check of a job: the newest result, or `not run yet`. */
export type CheckReport = CheckOutcome & { state: CheckResult["state"] | "not run yet" };

export const CHECK_TIMEOUT_MS = 10 * 60_000;

const OVERLAY = readFileSync(new URL("./check_overlay.js", import.meta.url), "utf8");

/** Fails for work with a change that no commit holds. The clone takes the committed work only. */
const COPY = 'set -eu; [ -z "$(git -C "$1" status --porcelain --untracked-files=normal)" ] || exit 3; git clone -q --no-hardlinks "$1" "$2"';

/** The overlay prints the first line. The output of the command goes nowhere: only its exit code counts. */
const RUN = 'set -eu; node --input-type=module -e "$3" -- "$1" "$2"; exec >/dev/null 2>&1; exec bash -c "$4"';

const shell = (script: string, ...args: string[]) => ["bash", "--norc", "--noprofile", "-c", script, "done-check", ...args];

/**
 * Run the check of one job: `<jobDir>/check/base` holds the base clone, and `<jobDir>/check/copy` gets the committed work of `workDir`, in one
 * sandbox. A second sandbox puts the base test and script files over the copy and runs `command` there. Only exit 0 gives `met`.
 */
export async function runDoneCheck(setting: CheckSetting, o: { workDir: string; command: string }): Promise<CheckOutcome & { state: "met" | "not met" }> {
	const checkDir = posix.join(posix.dirname(o.workDir), "check");
	const base = posix.join(checkDir, "base");
	const copy = posix.join(checkDir, "copy");
	const run = (argv: string[]) => setting.ports.run(argv, { cwd: ".", timeoutMs: CHECK_TIMEOUT_MS });
	const sandbox = (readOnly: string[], cwd: string, inner: string[]) => run(checkArgv({ nvmDir: setting.nvmDir, readOnly: [...setting.readOnly, ...readOnly], readWrite: [copy], cwd, inner }));
	// A run before can leave folders that it made read-only.
	await run(["sh", "-c", 'chmod -R u+rwX "$1" 2>/dev/null; rm -rf "$1" && mkdir -p "$1"', "sh", copy]);
	const copied = await sandbox([o.workDir], "/tmp", shell(COPY, o.workDir, copy));
	if (copied.exitCode !== 0) return { state: "not met", changed: [] };
	const ran = await sandbox([base], copy, shell(RUN, base, copy, OVERLAY, o.command));
	const changed = ran.stdout.startsWith("[") ? (JSON.parse(ran.stdout.split("\n", 1)[0]!) as string[]) : [];
	return { state: ran.exitCode === 0 ? "met" : "not met", changed };
}
