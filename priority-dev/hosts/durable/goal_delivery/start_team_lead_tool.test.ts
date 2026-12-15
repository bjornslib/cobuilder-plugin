import { readFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Message } from "@earendil-works/pi-ai";
import type { ConversationId, Harness } from "@earendil-works/pi-durable";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { fakeNotifier } from "../test_support/attention_modules.ts";
import { authorizationRecordsOf } from "../test_support/authorization_records.ts";
import { GOAL_INTRO, type GoalCall, goalModel } from "../test_support/goal_model.ts";
import { fakeRoute, loadStartOversightHost } from "../test_support/oversight_modules.ts";
import { fakeProcessPort } from "../test_support/process_port.ts";
import { SCRIPTED_MODEL } from "../test_support/scripted_model.ts";
import { CHILD_ID, messageLine, sessionTextAt, TEAM_LEAD_FILE } from "../test_support/steer_gate_modules.ts";
import type { SeenStop } from "../test_support/steering_model.ts";
import { context, waitUntil } from "../test_support/transcript_reader.ts";
import { loadServeWebPage, type WebGateway, type WebPageState } from "../test_support/web_channel_modules.ts";

// Slice 22, a goal reaches success (epic E6, decision of 2026-12-15). The engineer types a goal on the web page. The orchestrator starts a team lead
// for it with the tool `start_team_lead` { task } (goal_delivery/start_team_lead_tool.ts), and steers it at each stop. The tests run offline: the fake
// route, the fake machine, a scripted orchestrator model, the real gate with core/policy_execution/priority-policy.json, and the real gateway.
// test_support/goal_delivery_modules.ts holds the contract of the tool.

const NOW = 1_700_000_000_000;
const TOKEN = "goal-token-5d21c0";
const GOAL = "make the reader queue tests pass";
const OWN_REPLY = "Take the session store: it is the default you named.";
const STOPS = join(import.meta.dirname, "..", "orchestrator_judgement", "fixtures", "stops");
const QUESTION_STOP = JSON.parse(readFileSync(join(STOPS, "question-needs-human.json"), "utf8")) as Record<string, unknown>;

let dir: string;
let storeFile: string;
const open: Harness[] = [];
const gateways: WebGateway[] = [];

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "start-team-lead-"));
	storeFile = join(dir, "store.sqlite");
});

afterEach(async () => {
	for (const gateway of gateways.splice(0)) await gateway.close();
	for (const harness of open.splice(0)) await harness.close(context);
	await rm(dir, { recursive: true, force: true });
});

const start = (task: string): GoalCall => ({ name: "start_team_lead", args: { task } });

/** The orchestrator that the engineer wants: it starts a team lead for each goal, and answers each stop with its own reply. */
const startForGoal = (goal: string): GoalCall[] => [start(goal)];
const replyAtStop = (stop: SeenStop): GoalCall => ({ name: "steer_team_lead", args: { childId: stop.childId, text: OWN_REPLY, followsD1: false, readingHash: stop.readingHash } });

type Plan = { onGoal(goal: string, index: number): GoalCall[]; onStop?(stop: SeenStop, index: number): GoalCall | undefined };

/** One host on a fresh store, with the web page in front of it. `startFails` makes the route throw on start; `childId` renames the new team lead. */
async function openGoalHost(plan: Plan, route: { startFails?: Error; childId?: string } = {}) {
	const startOversightHost = await loadStartOversightHost();
	const model = goalModel(plan);
	const files: Record<string, string> = { [TEAM_LEAD_FILE]: sessionTextAt() };
	const { port } = fakeProcessPort(files, QUESTION_STOP);
	const fake = fakeRoute();
	const realStart = fake.route.start;
	fake.route.start = async (task) => {
		if (route.startFails !== undefined) throw route.startFails;
		const started = await realStart(task);
		return route.childId === undefined ? started : { ...started, childId: route.childId };
	};
	const notifications = await fakeNotifier(storeFile);
	const host = await startOversightHost({ storeFile, model: SCRIPTED_MODEL, models: model.models, route: fake.route, ports: port, notifier: notifications.notifier, now: () => NOW });
	open.push(host.harness);
	const serveWebPage = await loadServeWebPage();
	const gateway = await serveWebPage({ host, storeFile, token: TOKEN, port: 0 });
	gateways.push(gateway);
	const api = (path: string, init: RequestInit = {}) => fetch(new URL(path, gateway.url), { ...init, headers: { authorization: `Bearer ${TOKEN}`, "content-type": "application/json" } });
	return {
		host: host as typeof host & { teamLeads(): { childId: string; task: string }[] },
		model,
		files,
		fake,
		notifications,
		/** The engineer writes on the web page. */
		async write(text: string, requestId: string) {
			expect((await api("/api/answer", { method: "POST", body: JSON.stringify({ text, requestId }) })).status).toBe(200);
		},
		async state(): Promise<WebPageState> {
			return (await api("/api/state")).json() as Promise<WebPageState>;
		},
	};
}

type Opened = Awaited<ReturnType<typeof openGoalHost>>;

/** The tool results of one tool in the orchestrator conversation, in order. */
async function resultsOf(o: Opened, toolName: string): Promise<{ text: string; isError: boolean }[]> {
	const conversation = await o.host.harness.conversation(Number(o.host.orchestratorId) as ConversationId, context);
	const messages: Message[] = (await conversation?.context(context))?.messages ?? [];
	return messages.flatMap((message) =>
		message.role === "toolResult" && message.toolName === toolName
			? [{ text: message.content.map((block) => (block.type === "text" ? block.text : "")).join(""), isError: message.isError }]
			: [],
	);
}

const waitForResults = (o: Opened, toolName: string, count: number) =>
	waitUntil(
		() => resultsOf(o, toolName),
		(results) => results.length >= count,
	);

/** The stop of the team lead after it asked which store keeps the marks: the question stop of the slice 13 fixtures, at leaf m6. */
async function questionStop(o: Opened): Promise<void> {
	o.files[TEAM_LEAD_FILE] = sessionTextAt([
		messageLine("m5", "m4", "user", "continue"),
		messageLine("m6", "m5", "assistant", [{ type: "text", text: "The tests pass. Which store keeps the marks?" }]),
	]);
	await o.fake.stop("m6");
}

describe("the oversight host offers start_team_lead", () => {
	it("lists start_team_lead beside steer_team_lead in the tools of the orchestrator", async () => {
		const o = await openGoalHost({ onGoal: () => [] });
		await o.write(`${GOAL_INTRO}${GOAL}`, "g1");
		const calls = await waitUntil(
			async () => o.model.calls,
			(seen) => seen.length >= 1,
		);
		expect(calls[0]?.toolNames).toEqual(expect.arrayContaining(["start_team_lead", "steer_team_lead"]));
	});
});

describe("a goal on the web page starts one team lead", () => {
	it("the call starts the team lead through the route with the task, and the result is a data block that names the new childId", async () => {
		const o = await openGoalHost({ onGoal: startForGoal });
		await o.write(`${GOAL_INTRO}${GOAL}`, "g1");
		const [result] = await waitForResults(o, "start_team_lead", 1);
		expect(o.fake.started).toEqual([GOAL]);
		expect(result?.isError).toBe(false);
		expect(result?.text.startsWith("<team-lead-data")).toBe(true);
		expect(result?.text.endsWith("</team-lead-data>")).toBe(true);
		expect(result?.text).toContain(CHILD_ID);
	});

	it("the host lists the team lead with its task, and /api/state shows it", async () => {
		const o = await openGoalHost({ onGoal: startForGoal });
		await o.write(`${GOAL_INTRO}${GOAL}`, "g1");
		await waitForResults(o, "start_team_lead", 1);
		expect(o.host.teamLeads().map(({ childId, task }) => ({ childId, task }))).toEqual([{ childId: CHILD_ID, task: GOAL }]);
		const state = await o.state();
		expect(state.teamLeads).toEqual([expect.objectContaining({ id: CHILD_ID, task: GOAL })]);
	});

	it("escapes the childId that the route gives, so no text of the route can write a tag", async () => {
		const o = await openGoalHost({ onGoal: startForGoal }, { childId: 'lead<7>&"x"' });
		await o.write(`${GOAL_INTRO}${GOAL}`, "g1");
		const [result] = await waitForResults(o, "start_team_lead", 1);
		expect(result?.text).not.toContain("lead<7>");
		expect(result?.text).toContain("lead&lt;7&gt;&amp;");
	});

	it("a route that throws gives a stated failure as the result, not a tool error, and lists no team lead", async () => {
		const o = await openGoalHost({ onGoal: startForGoal }, { startFails: new Error("no machine for team leads-4c1e") });
		await o.write(`${GOAL_INTRO}${GOAL}`, "g1");
		const [result] = await waitForResults(o, "start_team_lead", 1);
		expect(result?.isError).toBe(false);
		expect(result?.text).toContain("no machine for team leads-4c1e");
		expect(o.host.teamLeads()).toEqual([]);
		expect((await o.state()).teamLeads).toEqual([]);
	});
});

describe("a repeat of the same task in one conversation starts nothing new", () => {
	it("two calls with the same task in one answer start one team lead, and both results name it", async () => {
		const o = await openGoalHost({ onGoal: (goal) => [start(goal), start(goal)] });
		await o.write(`${GOAL_INTRO}${GOAL}`, "g1");
		const results = await waitForResults(o, "start_team_lead", 2);
		expect(o.fake.started).toEqual([GOAL]);
		expect(o.host.teamLeads()).toHaveLength(1);
		expect(results.map(({ text }) => text.includes(CHILD_ID))).toEqual([true, true]);
	});

	it("a later call with the same task starts nothing new", async () => {
		const o = await openGoalHost({ onGoal: startForGoal });
		await o.write(`${GOAL_INTRO}${GOAL}`, "g1");
		await waitForResults(o, "start_team_lead", 1);
		await o.write(`${GOAL_INTRO}${GOAL}`, "g2");
		const results = await waitForResults(o, "start_team_lead", 2);
		expect(results).toHaveLength(2);
		expect(o.fake.started).toEqual([GOAL]);
		expect(o.host.teamLeads()).toHaveLength(1);
	});
});

describe("the orchestrator steers the team lead that it started", () => {
	it("a stop of that team lead gets the orchestrator's own reply, which passes under orchestrator-reply and reaches the route", async () => {
		const o = await openGoalHost({ onGoal: startForGoal, onStop: replyAtStop });
		await o.write(`${GOAL_INTRO}${GOAL}`, "g1");
		await waitForResults(o, "start_team_lead", 1);
		expect(o.fake.started, "start_team_lead started the team lead before its stop").toEqual([GOAL]);
		await questionStop(o);
		await waitForResults(o, "steer_team_lead", 1);
		expect(o.fake.steered.map(({ childId, text }) => ({ childId, text }))).toEqual([{ childId: CHILD_ID, text: OWN_REPLY }]);
		expect(authorizationRecordsOf(storeFile)).toEqual([expect.objectContaining({ childId: CHILD_ID, ruleId: "orchestrator-reply", followsD1: false, sentAt: NOW })]);
		expect(o.notifications.sent).toEqual([]);
	});
});

describe("the rules of the orchestrator name the tool", () => {
	it("orchestrator_judgement/goal_instructions.md names start_team_lead, and the stop rules that the tuning probe reads do not", () => {
		const judgement = join(import.meta.dirname, "..", "orchestrator_judgement");
		expect(readFileSync(join(judgement, "goal_instructions.md"), "utf8")).toContain("start_team_lead");
		expect(readFileSync(join(judgement, "orchestrator_instructions.md"), "utf8")).not.toContain("start_team_lead");
	});
});
