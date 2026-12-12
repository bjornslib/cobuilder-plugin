import { spawn, type ChildProcess } from "node:child_process";
import { join } from "node:path";

export type Scenario = "team-lead-working" | "report-in-flight" | "all-done" | "input-answered";

export type HostProcess = {
	/** The id of the orchestrator that the process printed on `READY`. */
	orchestratorId: string;
	/** Send SIGKILL, wait for the exit, and return the signal that ended the process. */
	kill(): Promise<NodeJS.Signals | null>;
};

const SCRIPT = join(import.meta.dirname, "killable_host_process.ts");

/** Start `killable_host_process.ts` on a store file, and resolve when it prints `READY <orchestratorId>`. */
export async function startHostProcess(storeFile: string, scenario: Scenario, timeoutMs = 40_000): Promise<HostProcess> {
	const child: ChildProcess = spawn(process.execPath, [SCRIPT, storeFile, scenario], { stdio: ["ignore", "pipe", "pipe"] });
	let output = "";
	const exited = new Promise<{ code: number | null; signal: NodeJS.Signals | null }>((resolve) => {
		child.once("exit", (code, signal) => resolve({ code, signal }));
	});
	const orchestratorId = await new Promise<string>((resolve, reject) => {
		const timer = setTimeout(() => {
			child.kill("SIGKILL");
			reject(new Error(`host process not READY after ${timeoutMs} ms (${scenario}):\n${output}`));
		}, timeoutMs);
		const onData = (chunk: Buffer) => {
			output += chunk.toString();
			const ready = /^READY (\S+)$/m.exec(output);
			if (ready?.[1] !== undefined) {
				clearTimeout(timer);
				resolve(ready[1]);
			}
		};
		child.stdout?.on("data", onData);
		child.stderr?.on("data", (chunk: Buffer) => {
			output += chunk.toString();
		});
		void exited.then(({ code, signal }) => {
			clearTimeout(timer);
			reject(new Error(`host process ended before READY (code ${code}, signal ${signal}) (${scenario}):\n${output}`));
		});
	});
	return {
		orchestratorId,
		async kill() {
			child.kill("SIGKILL");
			return (await exited).signal;
		},
	};
}
