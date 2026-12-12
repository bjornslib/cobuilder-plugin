import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Harness } from "@earendil-works/pi-durable";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { loadAdmitHostInput, loadStartHost } from "../test_support/host_modules.ts";
import { SCRIPTED_MODEL, scriptedModel, type ScriptedModel } from "../test_support/scripted_model.ts";
import { context, isIdle, textsOf, waitUntil } from "../test_support/transcript_reader.ts";

const settle = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

let dir: string;
let model: ScriptedModel;
let harness: Harness | undefined;
let orchestratorId: string;

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "host-input-"));
	model = scriptedModel();
	const startHost = await loadStartHost();
	({ harness, orchestratorId } = await startHost({
		storeFile: join(dir, "store.sqlite"),
		model: SCRIPTED_MODEL,
		models: model.models,
	}));
});

afterEach(async () => {
	await harness?.close(context);
	harness = undefined;
	await rm(dir, { recursive: true, force: true });
});

const users = (text: string) => textsOf(harness as Harness, orchestratorId, "user").then((all) => all.filter((item) => item.includes(text)));
const modelCallsWith = (text: string) => model.calls.filter((call) => call.lastText.includes(text));

describe("admitHostInput", () => {
	it("wakes the idle orchestrator, which answers the input", async () => {
		const admitHostInput = await loadAdmitHostInput();
		expect(await isIdle(harness as Harness, orchestratorId)).toBe(true);
		await admitHostInput(harness as Harness, orchestratorId, "status please", "host-1");
		const answers = await waitUntil(
			() => textsOf(harness as Harness, orchestratorId, "assistant"),
			(texts) => texts.includes("Heard: status please"),
		);
		expect(answers).toContain("Heard: status please");
	});

	it("reaches the orchestrator once", async () => {
		const admitHostInput = await loadAdmitHostInput();
		await admitHostInput(harness as Harness, orchestratorId, "status please", "host-2");
		await waitUntil(
			() => textsOf(harness as Harness, orchestratorId, "assistant"),
			(texts) => texts.includes("Heard: status please"),
		);
		await settle(300);
		expect(await users("status please")).toHaveLength(1);
		expect(modelCallsWith("status please")).toHaveLength(1);
	});

	it("does not admit a repeat requestId twice, one after the other", async () => {
		const admitHostInput = await loadAdmitHostInput();
		await admitHostInput(harness as Harness, orchestratorId, "same input", "host-3");
		await waitUntil(
			() => textsOf(harness as Harness, orchestratorId, "assistant"),
			(texts) => texts.includes("Heard: same input"),
		);
		await expect(admitHostInput(harness as Harness, orchestratorId, "same input", "host-3")).resolves.toBeUndefined();
		await settle(300);
		expect(await users("same input")).toHaveLength(1);
		expect(modelCallsWith("same input")).toHaveLength(1);
	});

	it("does not admit a repeat requestId twice, at the same time", async () => {
		const admitHostInput = await loadAdmitHostInput();
		await Promise.all([
			admitHostInput(harness as Harness, orchestratorId, "twin input", "host-4"),
			admitHostInput(harness as Harness, orchestratorId, "twin input", "host-4"),
		]);
		await waitUntil(
			() => textsOf(harness as Harness, orchestratorId, "assistant"),
			(texts) => texts.includes("Heard: twin input"),
		);
		await settle(300);
		expect(await users("twin input")).toHaveLength(1);
		expect(modelCallsWith("twin input")).toHaveLength(1);
	});

	it("admits the same text again under a new requestId", async () => {
		const admitHostInput = await loadAdmitHostInput();
		await admitHostInput(harness as Harness, orchestratorId, "again", "host-5a");
		await waitUntil(
			() => users("again"),
			(items) => items.length === 1,
		);
		await admitHostInput(harness as Harness, orchestratorId, "again", "host-5b");
		const items = await waitUntil(
			() => users("again"),
			(found) => found.length === 2,
		);
		expect(items).toHaveLength(2);
	});
});
