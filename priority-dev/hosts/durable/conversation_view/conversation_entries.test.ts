import { afterEach, describe, expect, it } from "vitest";
import { authorizationRecordsOf } from "../test_support/authorization_records.ts";
import {
	ASKED_TEXT,
	bearer,
	CHILD_ID,
	closeScenes,
	CONTINUE_TEXT,
	type ConversationEntry,
	entriesOf,
	ENTRY_KINDS,
	listConversations,
	openOtherLeadItem,
	openScene,
	OTHER_STEER,
	TASK,
} from "../test_support/conversation_view_scene.ts";
import { waitUntil } from "../test_support/transcript_reader.ts";

// Slice 25, the conversation view: what the two read-only routes list (the pinned contract is in test_support/conversation_view_scene.ts).
// Each scene is a real oversight host on a temp store with the scripted orchestrator model, and a real gateway in front of it.

afterEach(closeScenes);

const kindsOf = (entries: ConversationEntry[]) => entries.map((entry) => entry.kind);
const firstOf = (entries: ConversationEntry[], kind: string) => entries.find((entry) => entry.kind === kind);
const positionOf = (entries: ConversationEntry[], kind: string) => entries.findIndex((entry) => entry.kind === kind);

describe("GET /api/conversations", () => {
	it("lists the orchestrator first, then each team lead that the host started, with the count of its entries", async () => {
		const scene = await openScene("blocked");
		const list = await listConversations(scene.base);
		expect(list.map(({ id, kind }) => ({ id, kind }))).toEqual([
			{ id: scene.host.orchestratorId, kind: "orchestrator" },
			{ id: CHILD_ID, kind: "team-lead" },
		]);
		expect(list[1]?.title).toBe(TASK);
		expect(typeof list[0]?.title).toBe("string");
		expect(list[0]?.title.length).toBeGreaterThan(0);
		for (const conversation of list) expect(conversation.entries, conversation.id).toBe((await entriesOf(scene.base, conversation.id)).length);
		expect(list[0]?.entries).toBeGreaterThan(0);
	});
});

describe("GET /api/conversation/<id> of the orchestrator", () => {
	it("gives each entry a number from 1 in order, a kind of the contract, a text, and a time, with the time never going back", async () => {
		const scene = await openScene("blocked");
		const entries = await entriesOf(scene.base, scene.host.orchestratorId);
		expect(entries.length).toBeGreaterThan(0);
		expect(entries.map((entry) => entry.n)).toEqual(entries.map((_, at) => at + 1));
		for (const entry of entries) {
			expect(ENTRY_KINDS, `kind ${entry.kind}`).toContain(entry.kind);
			expect(typeof entry.text).toBe("string");
			expect(typeof entry.time).toBe("number");
		}
		expect(entries.map((entry) => entry.time)).toEqual(entries.map((entry) => entry.time).sort((a, b) => a - b));
	});

	it("shows the input, the tool call with its arguments, the tool result, and the answer of a blocked steer, then the gate decision and the attention item", async () => {
		const scene = await openScene("blocked");
		const entries = await entriesOf(scene.base, scene.host.orchestratorId);
		expect(kindsOf(entries)).toEqual(expect.arrayContaining(["input", "tool-call", "tool-result", "assistant", "gate", "attention"]));
		const input = firstOf(entries, "input");
		expect(input?.role).toBe("user");
		expect(input?.text).toContain(`<team-lead-data childId="${CHILD_ID}"`);
		const call = firstOf(entries, "tool-call");
		expect(call).toMatchObject({ role: "assistant", tool: "steer_team_lead" });
		expect(JSON.parse(call?.text ?? "null")).toMatchObject({ childId: CHILD_ID, text: ASKED_TEXT });
		const result = firstOf(entries, "tool-result");
		expect(result).toMatchObject({ role: "toolResult", tool: "steer_team_lead" });
		expect(result?.text).toContain("Steer outcome: blocked");
		const answer = firstOf(entries, "assistant");
		expect(answer?.role).toBe("assistant");
		expect(answer?.text).toContain("Tool result:");
		expect(firstOf(entries, "attention")?.text).toContain(ASKED_TEXT);
		const gate = firstOf(entries, "gate");
		expect(gate?.text).toContain("ASK");
		const state = (await (await fetch(`${scene.base}/api/state`, { headers: bearer() })).json()) as { attention: { ruleId: string }[] };
		expect(gate?.text).toContain(state.attention[0]?.ruleId as string);
	});

	it("keeps the order of the story: input, tool call, gate decision, attention item, and the tool result before the answer", async () => {
		const scene = await openScene("blocked");
		const entries = await entriesOf(scene.base, scene.host.orchestratorId);
		const order = ["input", "tool-call", "gate", "attention"].map((kind) => positionOf(entries, kind));
		expect(order.every((at) => at >= 0)).toBe(true);
		expect(order).toEqual([...order].sort((a, b) => a - b));
		expect(positionOf(entries, "tool-call")).toBeLessThan(positionOf(entries, "tool-result"));
		expect(positionOf(entries, "tool-result")).toBeLessThan(entries.findIndex((entry) => entry.kind === "assistant"));
	});

	it("shows the gate decision ALLOW and the authorization record of a steer that the gate allowed, with its action hash", async () => {
		const scene = await openScene("allowed");
		const entries = await entriesOf(scene.base, scene.host.orchestratorId);
		const [record] = authorizationRecordsOf(scene.storeFile);
		expect(record?.sentAt, "the steer was sent").not.toBeNull();
		const call = firstOf(entries, "tool-call");
		expect(JSON.parse(call?.text ?? "null")).toMatchObject({ childId: CHILD_ID, text: CONTINUE_TEXT });
		expect(firstOf(entries, "tool-result")?.text).toContain("Steer outcome: sent");
		const gate = firstOf(entries, "gate");
		expect(gate?.text).toContain("ALLOW");
		expect(gate?.text).toContain(record?.ruleId as string);
		const authorization = firstOf(entries, "authorization");
		expect(authorization?.text).toContain(record?.actionHash as string);
		expect(positionOf(entries, "tool-call")).toBeLessThan(positionOf(entries, "gate"));
		expect(positionOf(entries, "gate")).toBeLessThan(positionOf(entries, "authorization"));
		expect(kindsOf(entries)).not.toContain("attention");
	});

	it("shows a steer by the name of a lead in the conversation of that lead", async () => {
		const scene = await openScene("named");
		const entries = await entriesOf(scene.base, CHILD_ID);
		expect(JSON.parse(firstOf(entries, "tool-call")?.text ?? "null")).toMatchObject({ childId: "lead-7", text: CONTINUE_TEXT });
		expect(firstOf(entries, "tool-result")?.text).toContain("Steer outcome: sent");
	});

	it("holds the attention items of every team lead", async () => {
		const scene = await openScene("blocked");
		await openOtherLeadItem(scene);
		const entries = await entriesOf(scene.base, scene.host.orchestratorId);
		const attention = entries.filter((entry) => entry.kind === "attention").map((entry) => entry.text);
		expect(attention.some((text) => text.includes(ASKED_TEXT))).toBe(true);
		expect(attention.some((text) => text.includes(OTHER_STEER))).toBe(true);
	});
});

describe("GET /api/conversation/<id>?after=<n>", () => {
	it("gives only the entries after n, with the same numbers, and none after the last one", async () => {
		const scene = await openScene("blocked");
		const id = scene.host.orchestratorId;
		const all = await entriesOf(scene.base, id);
		expect(all.length).toBeGreaterThan(3);
		expect(await entriesOf(scene.base, id, 0)).toEqual(all);
		expect(await entriesOf(scene.base, id, 2)).toEqual(all.slice(2));
		expect(await entriesOf(scene.base, id, all.length)).toEqual([]);
	});

	it("keeps the numbers of the first read when a later entry comes", async () => {
		const scene = await openScene("blocked");
		const id = scene.host.orchestratorId;
		const before = await entriesOf(scene.base, id);
		await fetch(`${scene.base}/api/answer`, { method: "POST", headers: { "content-type": "application/json", ...bearer() }, body: JSON.stringify({ text: "Keep it short.", requestId: "view-1" }) });
		// The engineer answer is one input, and the orchestrator answers it with "Heard".
		const grown = await waitUntil(
			() => entriesOf(scene.base, id, before.length),
			(found) => found.some((entry) => entry.text === "Heard"),
		);
		expect(grown.some((entry) => entry.kind === "input" && entry.text.includes("Keep it short."))).toBe(true);
		expect(grown[0]?.n).toBe(before.length + 1);
		expect(await entriesOf(scene.base, id)).toEqual([...before, ...grown]);
	});

	it("gives 404 for an id that no conversation has", async () => {
		const scene = await openScene("blocked");
		expect((await fetch(`${scene.base}/api/conversation/${scene.host.orchestratorId}`, { headers: bearer() })).status).toBe(200);
		const res = await fetch(`${scene.base}/api/conversation/no-such-conversation`, { headers: bearer() });
		expect(res.status).toBe(404);
	});
});

describe("GET /api/conversation/<id> of a team lead", () => {
	it("holds the gate and attention entries of that team lead, and none of another team lead", async () => {
		const scene = await openScene("blocked");
		await openOtherLeadItem(scene);
		const lead = await entriesOf(scene.base, CHILD_ID);
		expect(kindsOf(lead)).toEqual(expect.arrayContaining(["gate", "attention"]));
		expect(lead.map((entry) => entry.n)).toEqual(lead.map((_, at) => at + 1));
		expect(lead.some((entry) => entry.text.includes(ASKED_TEXT))).toBe(true);
		expect(lead.some((entry) => entry.text.includes(OTHER_STEER))).toBe(false);
		const orchestrator = await entriesOf(scene.base, scene.host.orchestratorId);
		expect(orchestrator.some((entry) => entry.text.includes(OTHER_STEER))).toBe(true);
	});
});
