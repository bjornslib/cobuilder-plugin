import type { ProcessPort } from "../../../core/host_ports.ts";
import { LEAF_ID, SESSION_ID } from "./pi_session_file.ts";
import { sessionReadOf } from "./session_read_argv.ts";

type RunCall = { argv: string[]; cwd: string; timeoutMs: number };

/** What `priority read` prints for the fixture session: one JSON object, with the snake_case fields of `read_session`. */
export const READ_OUTPUT = {
	host: "pi",
	dialect: "pi",
	score_holds: false,
	session_id: SESSION_ID,
	leaf_id: LEAF_ID,
	stop_kind: "turn_end",
	brief: "digest-current",
	digest: { ran: "The agent reworked the queue.", result: "Two tests fail.", open_items: ["Which store keeps the marks?"], decisions: [] },
	digest_abstain: null,
	status: "waiting_answer",
	needs_human: true,
	priority: "P1",
	steps: [
		{ kind: "reply", text: "Use the session store for the marks." },
		{ kind: "continue", text: "Run the tests again." },
	],
	abstain: null,
};

/**
 * A fake process port for the machine of a team lead. It understands two commands and nothing else:
 *   - `priority read <file>`: any argv that holds the words `priority` and `read` and the file name. It prints `readOutput` as JSON, indented by two spaces.
 *   - a read of a file (`sessionReadOf`): the text of the file from `files`; exit 1 when the file is missing.
 * Any other command exits 127. `calls` lists every run, in order.
 */
export function fakeProcessPort(files: Record<string, string>, readOutput: object = READ_OUTPUT): { port: ProcessPort; calls: RunCall[] } {
	const calls: RunCall[] = [];
	const port: ProcessPort = {
		async run(argv, options) {
			calls.push({ argv: [...argv], cwd: options.cwd, timeoutMs: options.timeoutMs });
			const isRead = argv.includes("priority") && argv.includes("read");
			if (isRead) {
				const file = Object.keys(files).find((name) => argv.includes(name));
				if (file === undefined) return { exitCode: 1, stdout: "", stderr: "read failed: cannot read the session file" };
				return { exitCode: 0, stdout: JSON.stringify(readOutput, null, 2), stderr: "" };
			}
			const file = sessionReadOf(argv);
			if (file !== undefined) {
				const text = files[file];
				return text === undefined ? { exitCode: 1, stdout: "", stderr: `${argv[0]}: ${file}: No such file or directory` } : { exitCode: 0, stdout: text, stderr: "" };
			}
			return { exitCode: 127, stdout: "", stderr: `unsupported command: ${argv.join(" ")}` };
		},
	};
	return { port, calls };
}
