import { readFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Harness } from "@earendil-works/pi-durable";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { admitHostInput } from "../conversation_host/host_input.ts";
import { markSent, writeAuthorizationRecord } from "../steer_delivery/authorization_record.ts";
import { fakeNotifier } from "../test_support/attention_modules.ts";
import { loadGoalRunLog } from "../test_support/goal_delivery_modules.ts";
import { GOAL_INTRO, goalModel } from "../test_support/goal_model.ts";
import { loadStartHost } from "../test_support/host_modules.ts";
import { fakeRoute, loadStartOversightHost, toolResultTexts } from "../test_support/oversight_modules.ts";
import { fakeProcessPort } from "../test_support/process_port.ts";
import { SCRIPTED_MODEL, scriptedModel } from "../test_support/scripted_model.ts";
import { CHILD_ID, messageLine, sessionTextAt, TEAM_LEAD_FILE } from "../test_support/steer_gate_modules.ts";
import { context, waitUntil } from "../test_support/transcript_reader.ts";

// Slice 22, the live run log of a goal. goalRunLog(storeFile) reads the store of the host read-only, as runLog does
// (test_support/goal_delivery_modules.ts holds the contract): each sent steer with its time, team lead, rule, and followsD1; the presses of the
// engineer; his answers on the web page after the goal; and the team leads that the orchestrator started.

const NOW = 1_700_000_000_000;
const OWN_REPLY = "Take the session store: it is the default you named.";
const STOPS = join(import.meta.dirname, "..", "orchestrator_judgement", "fixtures", "stops");
const QUESTION_STOP = JSON.parse(readFileSync(join(STOPS, "question-needs-human.json"), "utf8")) as Record<string, unknown>;

let dir: string;
let storeFile: string;
const open: Harness[] = [];

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "goal-run-log-"));
	storeFile = join(dir, "store.sqlite");
});

afterEach(async () => {
	for (const harness of open.splice(0)) await harness.close(context);
	await rm(dir, { recursive: true, force: true });
});

const record = (actionHash: string, ruleId: string, followsD1: boolean) => ({ childId: CHILD_ID, actionHash, readingHash: "reading-1", followsD1, ruleId, at: NOW, sentAt: null });

describe("goalRunLog of a seeded store", () => {
	it("an empty store gives no steer and zero for each count", async () => {
		const { harness } = await (await loadStartHost())({ storeFile, model: SCRIPTED_MODEL, models: scriptedModel().models });
		open.push(harness);
		expect((await loadGoalRunLog())(storeFile)).toEqual({ steers: [], presses: 0, engineerAnswers: 0, teamLeads: 0 });
	});

	it("lists each sent steer in send order with its send time and rule, counts the presses, and skips a pending steer", async () => {
		const { harness } = await (await loadStartHost())({ storeFile, model: SCRIPTED_MODEL, models: scriptedModel().models });
		open.push(harness);
		const sent: [ReturnType<typeof record>, number][] = [
			[record("a-d1", "steer-d1-continue", true), NOW + 10],
			[record("a-own", "orchestrator-reply", false), NOW + 20],
			[record("a-press", "engineer-press", false), NOW + 30],
		];
		for (const [r, sentAt] of sent) {
			await writeAuthorizationRecord(harness, r);
			await markSent(harness, r, sentAt);
		}
		await writeAuthorizationRecord(harness, record("a-pending", "orchestrator-reply", false));

		const log = (await loadGoalRunLog())(storeFile);
		expect(log.steers).toEqual([
			{ time: NOW + 10, childId: CHILD_ID, ruleId: "steer-d1-continue", followsD1: true },
			{ time: NOW + 20, childId: CHILD_ID, ruleId: "orchestrator-reply", followsD1: false },
			{ time: NOW + 30, childId: CHILD_ID, ruleId: "engineer-press", followsD1: false },
		]);
		expect(log.presses).toBe(1);
	});

	it("counts the web inputs of the engineer after the first one, which holds the goal, and no other input", async () => {
		const { harness, orchestratorId } = await (await loadStartHost())({ storeFile, model: SCRIPTED_MODEL, models: scriptedModel().models });
		open.push(harness);
		await admitHostInput(harness, orchestratorId, "The engineer writes on the web page: Goal: make the tests pass", "web:g1");
		await admitHostInput(harness, orchestratorId, '<team-lead-data childId="team-lead-7">\n</team-lead-data>', "stop:team-lead-7:m4");
		await admitHostInput(harness, orchestratorId, "The engineer writes on the web page: use the session store", "web:a1");
		await admitHostInput(harness, orchestratorId, "The engineer writes on the web page: yes, push it", "web:a2");
		expect((await loadGoalRunLog())(storeFile).engineerAnswers).toBe(2);
	});
});

describe("goalRunLog of a goal run on the host", () => {
	it("one goal, one team lead, one reply of the orchestrator, and one later answer of the engineer", async () => {
		const startOversightHost = await loadStartOversightHost();
		const model = goalModel({
			onGoal: (goal) => [{ name: "start_team_lead", args: { task: goal } }],
			onStop: (stop) => ({ name: "steer_team_lead", args: { childId: stop.childId, text: OWN_REPLY, followsD1: false, readingHash: stop.readingHash } }),
		});
		const files: Record<string, string> = { [TEAM_LEAD_FILE]: sessionTextAt() };
		const { port } = fakeProcessPort(files, QUESTION_STOP);
		const fake = fakeRoute();
		const notifications = await fakeNotifier(storeFile);
		const host = await startOversightHost({ storeFile, model: SCRIPTED_MODEL, models: model.models, route: fake.route, ports: port, notifier: notifications.notifier, now: () => NOW });
		open.push(host.harness);
		const results = (count: number) =>
			waitUntil(
				() => toolResultTexts(host.harness, host.orchestratorId),
				(texts) => texts.length >= count,
			);

		await admitHostInput(host.harness, host.orchestratorId, `The engineer writes on the web page: ${GOAL_INTRO}make the reader queue tests pass`, "web:g1");
		await results(1);
		expect(fake.started, "start_team_lead started the team lead before its stop").toHaveLength(1);
		files[TEAM_LEAD_FILE] = sessionTextAt([
			messageLine("m5", "m4", "user", "continue"),
			messageLine("m6", "m5", "assistant", [{ type: "text", text: "The tests pass. Which store keeps the marks?" }]),
		]);
		await fake.stop("m6");
		await results(2);
		await admitHostInput(host.harness, host.orchestratorId, "The engineer writes on the web page: good, carry on", "web:a1");

		expect((await loadGoalRunLog())(storeFile)).toEqual({
			steers: [{ time: NOW, childId: CHILD_ID, ruleId: "orchestrator-reply", followsD1: false }],
			presses: 0,
			engineerAnswers: 1,
			teamLeads: 1,
		});
	});
});
