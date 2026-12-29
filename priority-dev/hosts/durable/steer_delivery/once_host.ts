// The oversight host with one lead in its first run, for a kill inside one steer. The session file of the lead and the list of
// delivered steers are on disk, so the next host sees what the dead one did. It imports no test runner: the killable child uses it too.
import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createModels } from "@earendil-works/pi-ai/models";
import { fauxAssistantMessage, fauxProvider, fauxText, fauxToolCall, type FauxResponseFactory } from "@earendil-works/pi-ai/providers/faux";
import type { ConversationId } from "@earendil-works/pi-durable";
import { readSavedThreads } from "@howaboua/pi-durable-board";
import type { ProcessPort } from "../../../core/host_ports.ts";
import { fakeNotifier } from "../test_support/attention_modules.ts";
import { loadStartOversightHost, toolResultTexts } from "../test_support/oversight_modules.ts";
import { messageText, SCRIPTED_MODEL } from "../test_support/scripted_model.ts";
import { messageLine } from "../test_support/steer_gate_modules.ts";
import type { TeamLeadRoute } from "../test_support/stop_delivery_modules.ts";
import { context, textsOf } from "../test_support/transcript_reader.ts";
import { sessionReadOf } from "../test_support/session_read_argv.ts";

export const LEAD = "team-lead-7";
export const TEXT = "Rebase on main, then report.";

/** `restart`: after the post, before the start. `steer`: after the start, before the send. `sent`: after the send. */
export type KillAt = "restart" | "steer" | "sent";
export type OnceOptions = { killAt?: KillAt | undefined; stopped?: boolean; unreadable?: boolean };

const filesOf = (dir: string) => ({ store: join(dir, "store.sqlite"), session: join(dir, "session.jsonl"), delivered: join(dir, "delivered.jsonl") });

export const storeOf = (dir: string) => filesOf(dir).store;

export function delivered(dir: string): { childId: string; text: string }[] {
	const file = filesOf(dir).delivered;
	return existsSync(file) ? readFileSync(file, "utf8").split("\n").filter(Boolean).map((line) => JSON.parse(line) as { childId: string; text: string }) : [];
}

const FIRST_RUN = `${JSON.stringify({ type: "session", id: "session-first" })}\n${messageLine("m1", null, "user", "Fix the reader queue")}\n`;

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
	faux.setResponses(Array.from({ length: 20 }, () => router));
	return models;
}

/** The route of the one lead. A new host has no process of the lead until a restart. Each steer goes into the session file, as Pi stores it. */
function leadRoute(dir: string, running: boolean, killAt: KillAt | undefined): TeamLeadRoute {
	const files = filesOf(dir);
	const die = (point: KillAt) => void (killAt === point && process.kill(process.pid, "SIGKILL"));
	return {
		start: async () => ({ childId: LEAD, sessionFile: files.session }),
		onStop() {},
		running: () => running,
		async restart() {
			die("restart");
			running = true;
		},
		async steer(childId, text) {
			if (!running) return "refused";
			die("steer");
			appendFileSync(files.session, `${messageLine(`s${delivered(dir).length}`, "m1", "user", text)}\n`);
			appendFileSync(files.delivered, `${JSON.stringify({ childId, text })}\n`);
			die("sent");
			return "queued";
		},
	};
}

function sessionPort(session: string, unreadable: boolean): ProcessPort {
	return {
		async run(argv) {
			if (sessionReadOf(argv) !== session) return { exitCode: 127, stdout: "", stderr: "fake: no such command" };
			if (unreadable) return { exitCode: 1, stdout: "", stderr: "cat: Input/output error" };
			return { exitCode: 0, stdout: readFileSync(session, "utf8"), stderr: "" };
		},
	};
}

export async function startOnceHost(dir: string, options: OnceOptions = {}) {
	const files = filesOf(dir);
	const first = !existsSync(files.session);
	if (first) writeFileSync(files.session, FIRST_RUN);
	const host = await (await loadStartOversightHost())({
		storeFile: files.store,
		model: SCRIPTED_MODEL,
		models: steerModel(),
		route: leadRoute(dir, first && options.stopped !== true, options.killAt),
		ports: sessionPort(files.session, options.unreadable === true),
		notifier: (await fakeNotifier(files.store)).notifier,
	});
	if (first) await host.startTeamLead("Fix the reader queue");
	const { storage } = host as typeof host & { storage: Parameters<typeof readSavedThreads>[0] };
	return {
		/** One input that makes the orchestrator steer the lead. It settles when the turn ends. */
		async steer(childId: string): Promise<void> {
			const conversation = await host.harness.conversation(Number(host.orchestratorId) as ConversationId, context);
			if (conversation === undefined) throw new Error("The host has no orchestrator conversation");
			const submission = await conversation.submit({ type: "input", content: `STEER ${JSON.stringify({ childId, text: TEXT })}`, requestId: "steer-1", whenBusy: "followUp" }, context);
			await submission.wait(context);
		},
		results: () => toolResultTexts(host.harness, host.orchestratorId),
		/** True once the orchestrator has answered the result of its steer. */
		answered: async () => (await textsOf(host.harness, host.orchestratorId, "assistant")).includes("Heard"),
		async postsWith(text: string) {
			const threads = await readSavedThreads(storage, Number(host.orchestratorId) as ConversationId, context);
			return threads.flatMap((thread) => thread.posts).filter((post) => post.text.includes(text));
		},
		close: () => host.harness.close(context),
	};
}
