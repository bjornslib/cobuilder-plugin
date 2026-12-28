// The Pi process of one team lead on the second machine, and its turns.
import { StringDecoder } from "node:string_decoder";
import { setTimeout as sleep } from "node:timers/promises";
import { openProcess, type RemoteExecutionEnv } from "@earendil-works/pi-env";
import type { BoardFamilyHost } from "../board_family_contract.ts";
import { answerBoardDialog } from "../pi_dialog_answer.ts";
import type { RunFolder } from "./lead_run_folder.ts";
import { logLine, note } from "./lead_run_log.ts";

export const TURN_MS = 240_000;

type PiEvent = Record<string, unknown> & { type?: string };

/** One Pi process: each raw line of both directions goes to the log. `message_update` lines are left out, because each repeats the whole message. */
export async function startPi(env: RemoteExecutionEnv, cwd: string, argv: string[], onEvent: (event: PiEvent) => void) {
	const decoder = new StringDecoder("utf8");
	let rest = "";
	const child = await openProcess(env.connection, {
		cwd,
		argv,
		onStdout: (bytes) => {
			rest += decoder.write(Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength));
			const lines = rest.split("\n");
			rest = lines.pop() ?? "";
			for (const line of lines) {
				if (line.startsWith('{"type":"message_update"')) continue;
				logLine("<", line);
				try {
					onEvent(JSON.parse(line) as PiEvent);
				} catch (error) {
					note(`stdout line not handled: ${String(error).slice(0, 200)}`);
				}
			}
		},
		onStderr: (bytes) => note(`stderr ${Buffer.from(bytes).toString("utf8").trim().slice(0, 500)}`),
	});
	const write = (line: string) => {
		logLine(">", line.trimEnd());
		child.write(line);
	};
	return { child, write, send: (command: object) => write(`${JSON.stringify(command)}\n`) };
}

type Dialog = PiEvent & { id: string; prefill: string };
export type Lead = Awaited<ReturnType<typeof openLead>>;

/** The team lead of the run, with one turn at a time. `hooks.beforeAnswer` runs while a dialog is open. */
export async function openLead(runFolder: RunFolder, host: BoardFamilyHost, argv: string[]) {
	const hooks: { beforeAnswer?: (dialog: Dialog) => Promise<void> } = {};
	const events: PiEvent[] = [];
	let settled = () => {};
	const pi = await startPi(runFolder.env, runFolder.launch.workDir, argv, (event) => {
		events.push(event);
		if (event.type === "agent_settled") settled();
		if (event.type !== "extension_ui_request" || event.method !== "editor") return;
		const dialog = event as Dialog;
		void (async () => {
			const opened = performance.now();
			await hooks.beforeAnswer?.(dialog);
			const called = performance.now();
			await answerBoardDialog(dialog, host, "alpha", pi.write);
			note(`dialog ${dialog.id}: host time ${(performance.now() - called).toFixed(1)} ms, open for ${(performance.now() - opened).toFixed(1)} ms`);
		})().catch((error: unknown) => note(`dialog ${dialog.id} failed: ${String(error)}`));
	});
	/** Send one prompt and wait for `agent_settled`. Gives the events of the turn. */
	const turn = async (label: string, message: string) => {
		note(`turn ${label}`);
		const from = events.length;
		const done = new Promise<boolean>((resolve) => {
			settled = () => resolve(true);
		});
		pi.send({ type: "prompt", message });
		const ok = await Promise.race([done, sleep(TURN_MS, false, { ref: false })]);
		note(`turn ${label}: ${ok ? "agent_settled" : `no agent_settled after ${TURN_MS} ms`}`);
		return events.slice(from);
	};
	return { ...pi, hooks, events, turn };
}
