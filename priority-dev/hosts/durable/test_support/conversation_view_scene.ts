import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { expect } from "vitest";
import type { Harness } from "@earendil-works/pi-durable";
import { fakeNotifier, loadOpenAttention } from "./attention_modules.ts";
import { exportOf } from "./host_modules.ts";
import { fakeRoute, loadStartOversightHost, STEERABLE_READ_OUTPUT } from "./oversight_modules.ts";
import { fakeProcessPort } from "./process_port.ts";
import { SCRIPTED_MODEL } from "./scripted_model.ts";
import { CHILD_ID, CONTINUE_TEXT, loadReplyAskGate, sessionTextAt, TEAM_LEAD_FILE } from "./steer_gate_modules.ts";
import { steeringModel } from "./steering_model.ts";
import { context, textsOf, waitUntil } from "./transcript_reader.ts";
import type { ServeWebPageOptions, WebGateway } from "./web_channel_modules.ts";

/**
 * The pinned contract of the conversation view (slice 25, read-only). `serveWebPage` takes one more option, `redact?: (text: string) => string`,
 * and the gateway serves two more routes. Both need the same Bearer token as `/api/state`: 401 without it.
 *   - `GET /api/conversations`: `ConversationSummary[]`, the orchestrator first and then each team lead that the host started. `entries` counts the
 *     entries that `GET /api/conversation/<id>` gives with no `after`.
 *   - `GET /api/conversation/<id>?after=<n>`: `{ entries: ConversationEntry[] }`, the entries with a number above `n` (all of them with no `after`),
 *     in order. 404 for an id that no conversation has. `n` counts from 1 in the order of the entries and does not change when later entries come.
 *
 * The entries of the orchestrator conversation, in the order of `time` (the Durable messages first when two entries share a time, then the gate,
 * authorization, and attention entries of the store):
 *   - `input` (role "user"): one host input, as the model got it. `assistant` (role "assistant"): the text of one answer of the model.
 *   - `tool-call` (role "assistant", `tool` the tool name): one tool call of the model, and `text` is the JSON of its arguments.
 *   - `tool-result` (role "toolResult", `tool` the tool name): the text of the result.
 *   - `gate`: the decision of the steer gate for one steer, `ALLOW <rule>`, `ASK <rule>`, or `DENY <rule>` in `text`. The store keeps the decision as the
 *     authorization record (ALLOW) or the attention item (ASK or DENY), and the entry takes the time of that document.
 *   - `authorization`: one authorization record of the store, with its action hash in `text`.
 *   - `attention`: one open attention item of the store, with the text of its steer in `text`.
 * A team lead conversation (id = its childId, `title` = its task) holds, in the order of `time`, the entries of its lead thread (`message` of the
 * orchestrator, `report` and `stop` of the lead) and the gate, authorization, and attention entries of that team lead only.
 * With `redact`, each returned `text` (and each `title`) is the output of `redact` for the text that it would show with no `redact`.
 */
export type ConversationSummary = { id: string; kind: string; title: string; entries: number };
export type ConversationEntry = { n: number; kind: string; role?: string; tool?: string; text: string; time: number };
export type Redact = (text: string) => string;
export const ENTRY_KINDS = ["input", "assistant", "tool-call", "tool-result", "gate", "authorization", "attention"];

type ServeWithRedact = (options: ServeWebPageOptions & { redact?: Redact }) => Promise<WebGateway>;
const loadServe = () => exportOf<ServeWithRedact>("../engineer_channels/web_gateway.ts", "serveWebPage");

export const TOKEN = "conversation-token-5b2f9d1c";
export const TASK = "Fix the reader queue";
/** The steer that the gate asks about: it is the `continue` step with one more sentence. */
export const ASKED_TEXT = `${CONTINUE_TEXT} Also run the linter.`;
export const OTHER_LEAD = "team-lead-9";
export const OTHER_STEER = "Rename the writer queue.";

type OpenAttention = Awaited<ReturnType<typeof loadOpenAttention>>;

/** "blocked": the orchestrator steers with `ASKED_TEXT`, the gate asks. "allowed": it steers with the `continue` step, the gate allows. "named": the same, with the name of the lead. */
export type ScenePlan = "blocked" | "allowed" | "named";

const dirs: string[] = [];
const harnesses: Harness[] = [];
const gateways: WebGateway[] = [];

export async function closeScenes(): Promise<void> {
	for (const gateway of gateways.splice(0)) await gateway.close();
	for (const harness of harnesses.splice(0)) await harness.close(context);
	for (const dir of dirs.splice(0)) await rm(dir, { recursive: true, force: true });
}

/**
 * One host with one started team lead and one stop that the scripted orchestrator answers with one steer. The scene waits until the orchestrator
 * has answered the tool result. `serve(redact)` opens a gateway in front of the host; it can run more than once, so a test sees one store through two gateways.
 */
export async function openScene(plan: ScenePlan) {
	const dir = await mkdtemp(join(tmpdir(), "conversation-view-"));
	dirs.push(dir);
	const storeFile = join(dir, "store.sqlite");
	const startOversightHost = await loadStartOversightHost();
	const model = steeringModel((stop) => ({
		name: "steer_team_lead",
		args: { childId: plan === "named" ? "lead-7" : stop.childId, text: plan === "blocked" ? ASKED_TEXT : CONTINUE_TEXT },
	}));
	const { port } = fakeProcessPort({ [TEAM_LEAD_FILE]: sessionTextAt() }, structuredClone(STEERABLE_READ_OUTPUT));
	const fake = fakeRoute();
	const notifications = await fakeNotifier(storeFile);
	const gate = await loadReplyAskGate();
	const host = await startOversightHost({ storeFile, model: SCRIPTED_MODEL, models: model.models, route: fake.route, ports: port, notifier: notifications.notifier, gate });
	harnesses.push(host.harness);
	await host.startTeamLead(TASK);
	await fake.stop("m4");
	await waitUntil(
		() => textsOf(host.harness, host.orchestratorId, "assistant"),
		(texts) => texts.some((text) => text.startsWith("Tool result:")),
	);
	const serve = async (redact?: Redact) => {
		const gateway = await (await loadServe())({ host, storeFile, token: TOKEN, port: 0, ...(redact === undefined ? {} : { redact }) });
		gateways.push(gateway);
		return `http://127.0.0.1:${gateway.port}`;
	};
	return { host, storeFile, serve, base: await serve() };
}

export type Scene = Awaited<ReturnType<typeof openScene>>;

/** An attention item of another team lead, written into the store as the steer gate would. */
export async function openOtherLeadItem(scene: Scene): Promise<void> {
	const openAttention: OpenAttention = await loadOpenAttention();
	const decision = { verdict: "ASK" as const, ruleId: "no-match", actionHash: "action-other-lead", readingHash: "reading-other" };
	await openAttention(decision, OTHER_LEAD, { harness: scene.host.harness, state: () => ({ teamLeads: [OTHER_LEAD], newestReadings: {} }), steer: { text: OTHER_STEER, now: Date.now } });
}

export const bearer = (token: string = TOKEN) => ({ authorization: `Bearer ${token}` });

export async function listConversations(base: string): Promise<ConversationSummary[]> {
	const res = await fetch(`${base}/api/conversations`, { headers: bearer() });
	expect(res.status, "GET /api/conversations").toBe(200);
	return (await res.json()) as ConversationSummary[];
}

export async function entriesOf(base: string, id: string, after?: number): Promise<ConversationEntry[]> {
	const res = await fetch(`${base}/api/conversation/${encodeURIComponent(id)}${after === undefined ? "" : `?after=${after}`}`, { headers: bearer() });
	expect(res.status, `GET /api/conversation/${id}`).toBe(200);
	return ((await res.json()) as { entries: ConversationEntry[] }).entries;
}

/** The row count of each table of the store, read without a write. A read of the view must leave each count as it was. */
export function storeCounts(storeFile: string): Record<string, number> {
	const db = new DatabaseSync(storeFile, { readOnly: true });
	try {
		const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").all() as { name: string }[];
		return Object.fromEntries(tables.map(({ name }) => [name, (db.prepare(`SELECT count(*) AS c FROM "${name}"`).get() as { c: number }).c]));
	} finally {
		db.close();
	}
}

export { CHILD_ID, CONTINUE_TEXT };
