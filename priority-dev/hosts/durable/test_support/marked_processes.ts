// Real processes that hold a team lead mark in their environment, and a machine on which the route can find them.
// Linux has /proc, and the route reads the real one. Elsewhere the machine gives it a fake folder in the same shape.
// It imports no test runner.
import { type ChildProcess, spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as pause } from "node:timers/promises";
import type { TeamLeadMachine } from "../team_lead_machine/team_lead_machine.ts";

export type Bystander = { pid: number; gone(): Promise<boolean>; alive(): boolean };

/** Ignores SIGTERM, so only SIGKILL ends it. It ends by itself after a minute if a test leaves it. */
const PROGRAM = "process.on('SIGTERM',()=>{});setTimeout(()=>{},60000);console.log('ready')";

/**
 * The fake /proc of the processes that `spawn` starts, and `machine`, which is `base` with `/proc` replaced by that folder in each command of its port that is not a narrowed launch.
 * On Linux, `machine` is `base`. So a route must read `/proc` through `machine.ports.run`, with the text `/proc` in the argv.
 */
export async function markedProcesses(base: TeamLeadMachine) {
	const fake = process.platform === "linux" ? undefined : await mkdtemp(join(tmpdir(), "fake-proc-"));
	const children: ChildProcess[] = [];
	const inFake = (arg: string) => arg.replace(/\/proc(?![\w-])/g, fake as string);
	const machine: TeamLeadMachine =
		fake === undefined ? base : { ...base, ports: { run: (argv, options) => base.ports.run(argv.includes("narrowed-launch") ? argv : argv.map(inFake), options) } };
	return {
		machine,
		/** A process whose environment holds `env` besides the environment of the test. */
		async start(env: Record<string, string>): Promise<Bystander> {
			const whole = { ...(process.env as Record<string, string>), ...env };
			const child = spawn(process.execPath, ["-e", PROGRAM], { env: whole, stdio: ["ignore", "pipe", "ignore"], detached: true });
			children.push(child);
			await once(child.stdout!, "data");
			const pid = child.pid!;
			if (fake !== undefined) {
				await mkdir(join(fake, String(pid)));
				await writeFile(join(fake, String(pid), "environ"), Object.entries(whole).map(([key, value]) => `${key}=${value}\0`).join(""));
			}
			const alive = () => child.exitCode === null && child.signalCode === null;
			return {
				pid,
				alive,
				async gone() {
					for (let i = 0; i < 100 && alive(); i++) await pause(20);
					return !alive();
				},
			};
		},
		async close(): Promise<void> {
			for (const child of children) child.kill("SIGKILL");
			if (fake !== undefined) await rm(fake, { recursive: true, force: true });
		},
	};
}
