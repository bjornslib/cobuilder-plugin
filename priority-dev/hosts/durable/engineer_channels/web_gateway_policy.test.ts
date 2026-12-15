import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Harness } from "@earendil-works/pi-durable";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { fakeNotifier } from "../test_support/attention_modules.ts";
import { fakeRoute, loadStartOversightHost, type OversightHostOptions, STEERABLE_READ_OUTPUT, toolResultTexts } from "../test_support/oversight_modules.ts";
import { BROKEN_JSON, CORE_POLICY_FILE, changesOf, editByHand, loadOpenPolicySource, type PolicySource, policyWithReply } from "../test_support/policy_source_modules.ts";
import { fakeProcessPort } from "../test_support/process_port.ts";
import { SCRIPTED_MODEL } from "../test_support/scripted_model.ts";
import { CHILD_ID, messageLine, REPLY_TEXT, sessionTextAt, TEAM_LEAD_FILE } from "../test_support/steer_gate_modules.ts";
import { type PlannedCall, type SeenStop, steeringModel } from "../test_support/steering_model.ts";
import { context, waitUntil } from "../test_support/transcript_reader.ts";
import { loadServeWebPage, type WebGateway, type WebPageState } from "../test_support/web_channel_modules.ts";

// policy-deciders slice 2, the switch on the page. `POST /api/policy` with the page token and `{ answers: boolean }` sets the verdict of the rule
// orchestrator-reply through `policy.setAnswers(answers, "engineer")` and answers 200 `{ answerSwitch }`. The scene runs offline: a real gateway
// on a free port, the oversight host with a fake route, a fake process port, a fake notifier, the scripted orchestrator model, and a real policy
// file in a temp folder. At each stop the orchestrator sends a reply that is not a D1 step, so the rule orchestrator-reply decides it.

const TOKEN = "policy-gateway-token-3f9a71";
const NOW = 1_700_000_000_000;
const sha = (file: string) => createHash("sha256").update(readFileSync(file)).digest("hex");

let dir: string;
let storeFile: string;
let policyFile: string;
const harnesses: Harness[] = [];
const gateways: WebGateway[] = [];

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "web-gateway-policy-"));
	storeFile = join(dir, "store.sqlite");
	policyFile = `${storeFile}.policy.json`;
});

afterEach(async () => {
	for (const gateway of gateways.splice(0)) await gateway.close();
	for (const harness of harnesses.splice(0)) await harness.close(context);
	await rm(dir, { recursive: true, force: true });
});

const reply = (stop: SeenStop): PlannedCall => ({ name: "steer_team_lead", args: { childId: stop.childId, text: REPLY_TEXT, followsD1: false, readingHash: stop.readingHash } });

/** The host with the policy source of `policyFile`, one started team lead, and the gateway with the same source in front of it. */
async function openGateway() {
	const openPolicySource = await loadOpenPolicySource();
	const policy: PolicySource = openPolicySource({ file: policyFile, defaultFile: CORE_POLICY_FILE, now: () => NOW, log: () => {} });
	const startOversightHost = await loadStartOversightHost();
	const serveWebPage = await loadServeWebPage();
	const files: Record<string, string> = { [TEAM_LEAD_FILE]: sessionTextAt() };
	const output = structuredClone(STEERABLE_READ_OUTPUT) as Record<string, unknown>;
	const { port } = fakeProcessPort(files, output);
	const fake = fakeRoute();
	const notifications = await fakeNotifier(storeFile);
	const options: OversightHostOptions & { policy: PolicySource } = { storeFile, model: SCRIPTED_MODEL, models: steeringModel(reply).models, route: fake.route, ports: port, notifier: notifications.notifier, now: () => NOW, policy };
	const host = await startOversightHost(options);
	harnesses.push(host.harness);
	await host.startTeamLead("Fix the reader queue");
	const gateway = await serveWebPage({ host, storeFile, token: TOKEN, port: 0, policy });
	gateways.push(gateway);
	let leaf = 4;
	/** The next stop of the team lead: a new leaf in the session file, so a new Reading. Resolves when the orchestrator has a new tool result. */
	const nextStop = async (): Promise<void> => {
		if (leaf > 4) {
			files[TEAM_LEAD_FILE] = sessionTextAt(Array.from({ length: leaf - 4 }, (_, i) => messageLine(`m${i + 5}`, `m${i + 4}`, "assistant", [{ type: "text", text: `Step ${i + 5} is done.` }])));
			output.leaf_id = `m${leaf}`;
		}
		const results = (await toolResultTexts(host.harness, host.orchestratorId)).length;
		await fake.stop(`m${leaf}`);
		leaf += 1;
		await waitUntil(
			() => toolResultTexts(host.harness, host.orchestratorId),
			(texts) => texts.length > results,
		);
	};
	return { base: `http://127.0.0.1:${gateway.port}`, fake, notifications, nextStop };
}

type Opened = Awaited<ReturnType<typeof openGateway>>;

function postPolicy(o: Opened, body: unknown, token: string | null = TOKEN): Promise<Response> {
	const headers: Record<string, string> = { "content-type": "application/json", ...(token === null ? {} : { authorization: `Bearer ${token}` }) };
	return fetch(`${o.base}/api/policy`, { method: "POST", headers, body: typeof body === "string" ? body : JSON.stringify(body) });
}

async function stateOf(o: Opened): Promise<WebPageState> {
	const res = await fetch(`${o.base}/api/state`, { headers: { authorization: `Bearer ${TOKEN}` } });
	expect(res.status).toBe(200);
	return (await res.json()) as WebPageState;
}

const replyVerdict = () => (JSON.parse(readFileSync(policyFile, "utf8")) as { rules: { id: string; verdict: string }[] }).rules.find((rule) => rule.id === "orchestrator-reply")?.verdict;

describe("POST /api/policy", () => {
	it("sets orchestrator-reply to ASK and to ALLOW, answers 200 with the answer switch, and GET /api/state shows it", async () => {
		const o = await openGateway();
		const off = await postPolicy(o, { answers: false });
		expect(off.status).toBe(200);
		expect(await off.json()).toEqual({ answerSwitch: "off" });
		expect(replyVerdict()).toBe("ASK");
		expect((await stateOf(o)).answerSwitch).toBe("off");
		const on = await postPolicy(o, { answers: true });
		expect(on.status).toBe(200);
		expect(await on.json()).toEqual({ answerSwitch: "on" });
		expect(replyVerdict()).toBe("ALLOW");
		expect((await stateOf(o)).answerSwitch).toBe("on");
	});

	it("appends one change log line for each change, with the author engineer", async () => {
		const o = await openGateway();
		await postPolicy(o, { answers: false });
		await postPolicy(o, { answers: true });
		expect(changesOf(policyFile)).toEqual([
			expect.objectContaining({ author: "engineer", answers: false, ruleId: "orchestrator-reply" }),
			expect.objectContaining({ author: "engineer", answers: true, ruleId: "orchestrator-reply" }),
		]);
	});

	it("refuses a request without the token, or with a wrong one: 401, and only the request with the token changes the file", async () => {
		const o = await openGateway();
		await stateOf(o);
		const before = sha(policyFile);
		expect((await postPolicy(o, { answers: false }, null)).status).toBe(401);
		expect((await postPolicy(o, { answers: false }, "policy-gateway-token-000000")).status).toBe(401);
		expect(sha(policyFile)).toBe(before);
		expect((await postPolicy(o, { answers: false })).status).toBe(200);
		expect(changesOf(policyFile)).toHaveLength(1);
	});

	it("refuses a bad body: 400, and the file and the change log stay as they are", async () => {
		const o = await openGateway();
		await stateOf(o);
		const before = sha(policyFile);
		for (const body of ["not json", {}, { answers: "yes" }, { answers: 1 }, { answers: null }, [true]]) {
			expect((await postPolicy(o, body)).status, JSON.stringify(body)).toBe(400);
		}
		expect(sha(policyFile)).toBe(before);
		expect(changesOf(policyFile)).toEqual([]);
	});

	it.each([
		["DENY", "custom"],
		["absent", "custom"],
		["broken", "error"],
	])("refuses with 409 when orchestrator-reply is %s (the switch is %s), and writes nothing", async (verdict, state) => {
		editByHand(policyFile, verdict === "broken" ? BROKEN_JSON : policyWithReply(verdict));
		const o = await openGateway();
		const before = sha(policyFile);
		for (const answers of [true, false]) expect((await postPolicy(o, { answers })).status, `answers ${answers}`).toBe(409);
		expect(sha(policyFile)).toBe(before);
		expect(changesOf(policyFile)).toEqual([]);
		expect((await stateOf(o)).answerSwitch).toBe(state);
	});
});

describe("the switch decides the next orchestrator reply, with no restart", () => {
	it("with the switch on, a reply reaches the team lead; after POST { answers: false }, the next reply opens an attention item", async () => {
		const o = await openGateway();
		await o.nextStop();
		expect(o.fake.steered.map(({ childId, text }) => ({ childId, text }))).toEqual([{ childId: CHILD_ID, text: REPLY_TEXT }]);
		expect((await postPolicy(o, { answers: false })).status).toBe(200);
		await o.nextStop();
		expect(o.fake.steered, "the reply under the switch off is not sent").toHaveLength(1);
		expect(o.notifications.sent).toEqual([expect.objectContaining({ childId: CHILD_ID, verdict: "ASK", ruleId: "orchestrator-reply" })]);
		const state = await stateOf(o);
		expect(state.answerSwitch).toBe("off");
		expect(state.attention).toEqual([expect.objectContaining({ childId: CHILD_ID, verdict: "ASK", ruleId: "orchestrator-reply", text: REPLY_TEXT })]);
		expect((await postPolicy(o, { answers: true })).status).toBe(200);
		await o.nextStop();
		expect(o.fake.steered.map(({ text }) => text)).toEqual([REPLY_TEXT, REPLY_TEXT]);
	});
});
