import { spawn } from "node:child_process";
import { realpathSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve, sep } from "node:path";
import type { ProcessPort } from "../../../core/host_ports.ts";
import type { LeadProcess, TeamLeadMachine } from "../team_lead_machine/team_lead_machine.ts";
import { sessionReadOf } from "./session_read_argv.ts";

/** The `open` that a fake team lead machine calls. The test injects it, so no program starts and no connection opens. */
export type FakeOpen = (connection: object, options: Parameters<TeamLeadMachine["open"]>[0]) => ReturnType<TeamLeadMachine["open"]>;

type CommandResult = Awaited<ReturnType<TeamLeadMachine["ports"]["run"]>>;

/** What a test replaces on a fake machine. `run` answers first, and `undefined` falls through to the default answers. */
export type FakeMachineOverrides = {
	run?: (argv: string[]) => Promise<CommandResult | undefined>;
	makeFolder?: TeamLeadMachine["makeFolder"];
};

/** The OS temp folder: the only place where the default `makeFolder` makes a folder. */
const TEMP_ROOT = realpathSync(tmpdir());
const underTemp = (path: string) => resolve(path).startsWith(`${TEMP_ROOT}${sep}`);

/** A Pi session file whose newest entry has the id `leaf`. */
const sessionText = (leaf: string) => `{"type":"session","id":"session-fake"}\n{"type":"message","id":"${leaf}"}\n`;

/**
 * A team lead machine whose processes start through `open`, on `connection`.
 * Its `ports` answers a session read with a session whose newest entry is `leaf-1` on the first read, `leaf-2` on the second, and so on.
 * With `failFirstLeafRead`, the first read exits 1. Any other command exits 1.
 * Its `makeFolder` makes a folder under the OS temp folder and does nothing elsewhere. `overrides` replaces either one.
 */
export function fakeTeamLeadMachine(folder: string, connection: object, open: FakeOpen, failFirstLeafRead = false, overrides: FakeMachineOverrides = {}): TeamLeadMachine {
	let leafReads = 0;
	return {
		folder,
		ports: {
			run: async (argv) => {
				const answer = await overrides.run?.(argv);
				if (answer !== undefined) return answer;
				if (sessionReadOf(argv) === undefined) return { exitCode: 1, stdout: "", stderr: "fake: no such command" };
				leafReads += 1;
				if (failFirstLeafRead && leafReads === 1) return { exitCode: 1, stdout: "", stderr: "fake: cat failed" };
				return { exitCode: 0, stdout: sessionText(`leaf-${leafReads}`), stderr: "" };
			},
		},
		open: (options) => open(connection, options),
		makeFolder: overrides.makeFolder ?? (async (path: string) => {
			if (underTemp(path)) await mkdir(path, { recursive: true });
		}),
	};
}

const TIMED_OUT = 124;

/**
 * A team lead machine that runs each program with node:child_process, and makes each folder with mkdir.
 * It answers the same cases as the real daemon: output, exit code, timeout (exit 124 and `timed out after <ms> ms` on stderr, as `machinePort` gives), and a folder that cannot be made.
 * Unlike the daemon, it runs each program with the environment of the test.
 */
export function standInTeamLeadMachine(folder: string): TeamLeadMachine {
	return {
		folder,
		ports: { run: (argv, options) => runToEnd(argv, folder, options) },
		open: async (o) => startProgram(o),
		makeFolder: async (path) => {
			await mkdir(path, { recursive: true });
		},
	};
}

type RunResult = Awaited<ReturnType<ProcessPort["run"]>>;

function runToEnd(argv: readonly string[], cwd: string, options: Parameters<ProcessPort["run"]>[1]): Promise<RunResult> {
	let resolveRun!: (result: RunResult) => void;
	let rejectRun!: (error: unknown) => void;
	const promise = new Promise<RunResult>((resolve, reject) => {
		resolveRun = resolve;
		rejectRun = reject;
	});
	const child = spawn(argv[0] as string, argv.slice(1), { cwd, env: { ...process.env, ...options.env }, stdio: ["pipe", "pipe", "pipe"] });
	let stdout = "";
	let stderr = "";
	let timedOut = false;
	child.stdout.setEncoding("utf8").on("data", (chunk: string) => (stdout += chunk));
	child.stderr.setEncoding("utf8").on("data", (chunk: string) => (stderr += chunk));
	child.stdin.end();
	const timer = setTimeout(() => {
		timedOut = true;
		child.kill();
	}, options.timeoutMs);
	child.once("error", (error) => {
		clearTimeout(timer);
		rejectRun(error);
	});
	child.once("close", (code) => {
		clearTimeout(timer);
		resolveRun({ exitCode: timedOut ? TIMED_OUT : (code ?? 1), stdout, stderr: timedOut ? `${stderr}timed out after ${options.timeoutMs} ms` : stderr });
	});
	return promise;
}

function startProgram(o: Parameters<TeamLeadMachine["open"]>[0]): LeadProcess {
	const child = spawn(o.argv[0] as string, o.argv.slice(1), { cwd: o.cwd, stdio: ["pipe", "pipe", "ignore"] });
	child.stdout.on("data", (bytes: Buffer) => o.onStdout(bytes));
	const exited = new Promise<number>((resolve, reject) => {
		child.once("error", reject);
		child.once("close", (code) => resolve(code ?? 1));
	});
	return {
		write: (text) => {
			child.stdin.write(text);
		},
		closeStdin: () => {
			child.stdin.end();
		},
		close: () => {
			child.kill();
		},
		exited,
	};
}
