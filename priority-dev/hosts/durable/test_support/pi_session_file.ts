/** The session file of one Pi team lead, as Pi writes it: one JSON object on each line, LF only, a `session` header first. */
export const SESSION_ID = "sess-1";
export const SESSION_FILE = "/tmp/priority-dev/team-lead-1.jsonl";
/** The id of the last entry of the file. `priority read` reports it as `leaf_id`. */
export const LEAF_ID = "m4";

/** Two long text blocks. The last assistant message holds both, so the last response joins them with one newline. */
const FIRST_BLOCK = `Done with the reader. ${"The queue now keeps only the newest waiting stop. ".repeat(260)}`;
const SECOND_BLOCK = `Open question: which store keeps the marks? ${"Ünïcödé and 日本語 stay whole. ".repeat(200)}END`;

/** The text of the last assistant message: its text blocks, joined with "\n". Thinking and tool calls are left out. */
export const LAST_RESPONSE = `${FIRST_BLOCK}\n${SECOND_BLOCK}`;

const entry = (value: object) => JSON.stringify(value);

/** The lines of the fixture file, without a trailing newline. */
export const SESSION_LINES: string[] = [
	entry({ type: "session", version: 3, id: SESSION_ID, timestamp: "2026-12-12T09:00:00.000Z", cwd: "/work/app" }),
	entry({ type: "message", id: "m1", parentId: null, timestamp: "2026-12-12T09:00:01.000Z", message: { role: "user", content: "Fix the reader queue" } }),
	entry({
		type: "message",
		id: "m2",
		parentId: "m1",
		timestamp: "2026-12-12T09:00:02.000Z",
		message: {
			role: "assistant",
			content: [
				{ type: "thinking", thinking: "plan the edit" },
				{ type: "text", text: "Working on the queue now." },
				{ type: "toolCall", id: "call-1", name: "bash", arguments: { command: "npm test" } },
			],
		},
	}),
	entry({
		type: "message",
		id: "m3",
		parentId: "m2",
		timestamp: "2026-12-12T09:00:03.000Z",
		message: { role: "toolResult", toolCallId: "call-1", toolName: "bash", content: [{ type: "text", text: "2 tests failed" }], isError: false },
	}),
	entry({
		type: "message",
		id: LEAF_ID,
		parentId: "m3",
		timestamp: "2026-12-12T09:00:04.000Z",
		message: {
			role: "assistant",
			content: [
				{ type: "thinking", thinking: "SECRET-THOUGHTS must never reach the orchestrator" },
				{ type: "text", text: FIRST_BLOCK },
				{ type: "text", text: SECOND_BLOCK },
			],
		},
	}),
];

/** The whole file as `cat` prints it: each line ends with LF. */
export const SESSION_TEXT = `${SESSION_LINES.join("\n")}\n`;
