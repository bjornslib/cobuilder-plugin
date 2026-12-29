// The pinned contract of attention_notification/open_ask.ts (slice 20), and an orchestrator model that escalates.
import { createModels, type Models } from "@earendil-works/pi-ai/models";
import { fauxAssistantMessage, fauxProvider, fauxText, fauxToolCall, type FauxResponseFactory } from "@earendil-works/pi-ai/providers/faux";
import type { Harness } from "@earendil-works/pi-durable";
import type { Notifier } from "./attention_modules.ts";
import { GOAL_INTRO } from "./goal_model.ts";
import { exportOf } from "./host_modules.ts";
import { messageText } from "./scripted_model.ts";
import type { OrchestratorState } from "./steer_gate_modules.ts";
import { seenStop, type SeenStop } from "./steering_model.ts";

export type AskItem = {
	kind?: "gate" | "question" | "process-exit" | "board-post" | "grant";
	childId?: string;
	level: "N0" | "N1" | "N2";
	actionHash: string;
	number?: number;
	time?: number;
	text?: string;
	reason?: string;
};

/** `source` names what asked: a second call for one source opens nothing and gives null. */
export type Ask = { kind: "question" | "process-exit"; childId?: string; source: string; text: string; reason: string };

/** `now` stamps the item. */
export type AskDeps = { harness: Harness; state(): OrchestratorState; now(): number; notifier: Notifier };

export type OpenAsk = (ask: Ask, deps: AskDeps) => Promise<AskItem | null>;

export const loadOpenAsk = () => exportOf<OpenAsk>("../attention_notification/open_ask.ts", "openAsk");
export const loadIsEscalation = () => exportOf<(text: string) => boolean>("../attention_notification/open_ask.ts", "isEscalation");

export type Replies = {
	/** The answer to a stop of a team lead. Omitted: "Heard". */
	stop?(stop: SeenStop, index: number): string | { name: string; args: object };
	/** The answer to a board input (`<board-data`). Omitted: "Heard". */
	board?(input: string): string;
};

/**
 * An orchestrator model. A stop and a board input get the answer of `replies`. An input with GOAL_INTRO starts one team lead. "ASK_ME <text>"
 * gets <text> as the answer, "STEER <json>" one `steer_team_lead` call, and "BOARD_POST <json>" one `board_post` call. Else "Heard".
 */
export function escalatingModel(replies: Replies = {}): Models {
	const faux = fauxProvider({ provider: "faux", models: [{ id: "scripted" }] });
	const models = createModels();
	models.setProvider(faux.provider);
	let stops = 0;
	const say = (text: string) => fauxAssistantMessage(fauxText(text));
	const use = (name: string, args: object) => fauxAssistantMessage(fauxToolCall(name, args as Record<string, never>), { stopReason: "toolUse" });
	const router: FauxResponseFactory = async ({ messages }) => {
		const last = [...messages].reverse().find((message) => message.role !== "system");
		const text = messageText(last);
		if (last?.role !== "user") return say(`Tool result: ${text}`);
		const stop = seenStop(text);
		if (stop !== undefined) {
			const answer = replies.stop?.(stop, stops++) ?? "Heard";
			return typeof answer === "string" ? say(answer) : use(answer.name, answer.args);
		}
		if (text.startsWith("<board-data")) return say(replies.board?.(text) ?? "Heard");
		if (text.startsWith("STEER ")) return use("steer_team_lead", JSON.parse(text.slice(6)));
		if (text.startsWith("BOARD_POST ")) return use("board_post", JSON.parse(text.slice(11)));
		if (text.includes(GOAL_INTRO)) return use("start_team_lead", { task: text.slice(text.indexOf(GOAL_INTRO) + GOAL_INTRO.length) });
		const asked = text.indexOf("ASK_ME ");
		return say(asked === -1 ? "Heard" : text.slice(asked + 7));
	};
	faux.setResponses(Array.from({ length: 200 }, () => router));
	return models;
}
