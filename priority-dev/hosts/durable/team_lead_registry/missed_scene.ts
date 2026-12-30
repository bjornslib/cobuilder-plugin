// The oversight host on a real store, with team leads whose Pi session files are on disk, so a later host reads what an earlier one left.
// It imports no test runner: the killable child uses it too.
import { createHash } from "node:crypto";
import { appendFileSync, existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createModels } from "@earendil-works/pi-ai/models";
import { fauxAssistantMessage, fauxProvider, fauxText, fauxToolCall, type FauxResponseFactory } from "@earendil-works/pi-ai/providers/faux";
import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import type { ConversationId } from "@earendil-works/pi-durable";
import type { ProcessPort } from "../../../core/host_ports.ts";
import { piSession } from "../coding_harness/pi/pi_session.ts";
import type { TeamLeadRoute } from "../stop_delivery/team_lead_route.ts";
import { startOversightHost } from "../team_lead_oversight/oversight_host.ts";
import { fakeNotifier } from "../test_support/attention_modules.ts";
import { READ_OUTPUT } from "../test_support/process_port.ts";
import { realPort } from "../test_support/real_machine.ts";
import { messageText, SCRIPTED_MODEL } from "../test_support/scripted_model.ts";
import { sessionReadOf } from "../test_support/session_read_argv.ts";
import { isIdle, textsOf } from "../test_support/transcript_reader.ts";

/** The text of the steer that a test loses or delivers. */
export const STEER_TEXT = "Rebase on main and name the branch orchid-77.";

export const storeOf = (dir: string) => join(dir, "store.sqlite");
export const sessionOf = (dir: string, childId: string) => join(dir, `${childId}.jsonl`);
const deliveredFile = (dir: string) => join(dir, "delivered.log");

export const delivered = (dir: string): { childId: string; text: string }[] =>
	existsSync(deliveredFile(dir)) ? readFileSync(deliveredFile(dir), "utf8").split("\n").filter(Boolean).map((line) => JSON.parse(line) as { childId: string; text: string }) : [];

/** Append one message entry as Pi writes it, and give its id. An assistant entry with no `stopReason` is a finished answer. */
export function say(dir: string, childId: string, role: "user" | "assistant" | "toolResult", text: string, stopReason = "stop"): string {
	const file = sessionOf(dir, childId);
	const lines = readFileSync(file, "utf8").split("\n").filter(Boolean);
	const id = `e${lines.length}`;
	const message = {
		role,
		content: [{ type: "text", text }, ...(stopReason === "toolUse" ? [{ type: "toolCall", id: `call-${id}`, name: "bash", arguments: { command: "npm test" } }] : [])],
		...(role === "assistant" ? { stopReason } : {}),
		...(role === "toolResult" ? { toolCallId: "call-1", toolName: "bash", isError: false } : {}),
	};
	const parentId = lines.length > 1 ? `e${lines.length - 1}` : null;
	appendFileSync(file, `${JSON.stringify({ type: "message", id, parentId, timestamp: new Date().toISOString(), message })}\n`);
	return id;
}

const header = (childId: string) => `${JSON.stringify({ type: "session", version: 3, id: `sess-${childId}`, timestamp: new Date().toISOString(), cwd: "/work/app" })}\n`;

/** `file`: a lead in its first run. `header`: Pi wrote no message yet. `none`: the lead never started its session. */
export type Born = "file" | "header" | "none";

/** One `steer_team_lead` call for each input "STEER <json>", else one short text. */
function steerModel() {
	const faux = fauxProvider({ provider: "faux", models: [{ id: "scripted" }] });
	const models = createModels();
	models.setProvider(faux.provider);
	const router: FauxResponseFactory = async ({ messages }) => {
		const last = [...messages].reverse().find((message) => message.role !== "system");
		const text = messageText(last);
		if (last?.role === "user" && text.startsWith("STEER ")) return fauxAssistantMessage(fauxToolCall("steer_team_lead", JSON.parse(text.slice(6))), { stopReason: "toolUse" });
		return fauxAssistantMessage(fauxText("Heard"));
	};
	faux.setResponses(Array.from({ length: 300 }, () => router));
	return models;
}

/** Reads run the real safe read. `priority read` answers for the file that it gets. A read of a file in `failing` fails. */
function machinePort(failing: ReadonlySet<string>): ProcessPort {
	const real = realPort().port;
	return {
		async run(argv, options) {
			if (argv[0] === "priority" && argv[1] === "read") {
				const text = readFileSync(argv[2]!, "utf8");
				return { exitCode: 0, stdout: JSON.stringify({ ...READ_OUTPUT, session_id: piSession.sessionId(text), leaf_id: piSession.newestLeafId(text) }), stderr: "" };
			}
			const file = sessionReadOf(argv);
			if (file !== undefined && failing.has(file)) return { exitCode: 1, stdout: "", stderr: "dd: Input/output error" };
			return real.run(argv, options);
		},
	};
}

export type MissedOptions = {
	/** The store, when it is not the one in `dir`. */
	storeFile?: string;
	/** Session files whose reads fail. */
	failing?: string[];
};

export async function startMissedHost(dir: string, options: MissedOptions = {}) {
	const running = new Set<string>();
	/** `dropSteers`: Pi answers `queued` and dies before it writes the steer. */
	const behaviour = { born: "file" as Born, dropSteers: false };
	let onStop: Parameters<TeamLeadRoute["onStop"]>[0] | undefined;
	const route: TeamLeadRoute = {
		async start(task) {
			const childId = `team-lead-${readdirSync(dir).filter((name) => name.startsWith("born-")).length + 1}`;
			writeFileSync(join(dir, `born-${childId}`), "");
			if (behaviour.born !== "none") writeFileSync(sessionOf(dir, childId), header(childId));
			if (behaviour.born === "file") say(dir, childId, "user", task);
			running.add(childId);
			return { childId, sessionFile: sessionOf(dir, childId) };
		},
		onStop(handler) {
			onStop = handler;
		},
		running: (childId) => running.has(childId),
		async restart(childId) {
			running.add(childId);
		},
		async steer(childId, text) {
			if (!running.has(childId)) return "refused";
			appendFileSync(deliveredFile(dir), `${JSON.stringify({ childId, text })}\n`);
			if (!behaviour.dropSteers) say(dir, childId, "user", text);
			return "queued";
		},
	};
	const storeFile = options.storeFile ?? storeOf(dir);
	const host = await startOversightHost({
		storeFile,
		model: SCRIPTED_MODEL,
		models: steerModel(),
		route,
		ports: machinePort(new Set(options.failing)),
		notifier: (await fakeNotifier(storeFile)).notifier,
		gate: (call) => ({ verdict: "ALLOW", ruleId: "test-allow", actionHash: createHash("sha256").update(JSON.stringify(call)).digest("hex"), readingHash: "" }),
	});
	const orchestrator = Number(host.orchestratorId) as ConversationId;
	const users = () => textsOf(host.harness, host.orchestratorId, "user");
	/** The user messages, once the orchestrator is idle and nothing new came for a while. */
	const settled = async (quietMs = 450) => {
		let last = "";
		let since = Date.now();
		for (const deadline = Date.now() + 15_000; Date.now() < deadline; ) {
			const now = JSON.stringify(await users());
			if (now !== last || !(await isIdle(host.harness, host.orchestratorId))) [last, since] = [now, Date.now()];
			else if (Date.now() - since >= quietMs) break;
			await new Promise((resolve) => setTimeout(resolve, 25));
		}
		return users();
	};
	let inputs = 0;
	return {
		host,
		behaviour,
		settled,
		async lead(born: Born = "file"): Promise<string> {
			behaviour.born = born;
			return (await host.startTeamLead("Fix the reader queue")).childId;
		},
		/** The route reads the newest leaf of the session file and tells the host of the stop. */
		async stop(childId: string): Promise<void> {
			await onStop!({ childId, leafId: piSession.newestLeafId(readFileSync(sessionOf(dir, childId), "utf8"))! });
		},
		/** One input that makes the orchestrator steer the lead. */
		async steer(childId: string, text = STEER_TEXT): Promise<void> {
			const conversation = await host.harness.conversation(orchestrator, BACKGROUND_CONTEXT);
			const submission = await conversation!.submit({ type: "input", content: `STEER ${JSON.stringify({ childId, text })}`, requestId: `steer-input-${process.pid}-${Date.now()}-${inputs++}`, whenBusy: "followUp" }, BACKGROUND_CONTEXT);
			await submission.wait(BACKGROUND_CONTEXT);
		},
		/** True when the orchestrator has an input or a record of this request id. */
		async admitted(requestId: string): Promise<boolean> {
			return (await host.harness.commit((tx) => tx.submissionByRequest(orchestrator, requestId), BACKGROUND_CONTEXT)) !== undefined;
		},
		async close(): Promise<void> {
			await settled(150);
			host.stopDigests();
			await host.harness.close(BACKGROUND_CONTEXT);
		},
	};
}
