import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { CHILD_ID } from "../test_support/steer_gate_modules.ts";
import { expectSoon, sentTo } from "../test_support/telegram_delivery_modules.ts";
import { KEY_VALUE, loadCreateRedactor, type OpenedSecretHost, openSecretHost, type SecretHostOptions, seenStops, TOKEN, TOKEN_NAME, vaultFile } from "../test_support/secret_sharing_modules.ts";
import { CHAT } from "../test_support/secret_sharing_modules.ts";

// Slice 24, Secrets by name: a value that a team lead prints is never in what the orchestrator model gets, in the store, on the web page, or on Telegram.
// A goal names `secret:API_TOKEN` first, so the host has read the value from the vault. The tests run offline, as in secret_vault_start.test.ts.

const SCENE = { timeout: 40_000 };
const GOAL = `Deploy the site with secret:${TOKEN_NAME}.`;
const MARKER = `[secret:${TOKEN_NAME}]`;
const settle = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

let dir: string;
let storeFile: string;
const hosts: OpenedSecretHost[] = [];

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "secret-surfaces-"));
	storeFile = join(dir, "store.sqlite");
});

afterEach(async () => {
	for (const host of hosts.splice(0)) await host.close();
	await rm(dir, { recursive: true, force: true });
});

async function open(o: Omit<SecretHostOptions, "storeFile" | "redactor">, env: Record<string, string> = {}, keyNames: string[] = []) {
	const redactor = (await loadCreateRedactor())({ env, keyNames });
	const host = await openSecretHost({ storeFile, redactor, ...o });
	hosts.push(host);
	return host;
}

/** The goal starts the team lead (and so the host reads the vault), and then the team lead stops with its output in its session file. */
async function stopAfterGoal(o: OpenedSecretHost) {
	await o.webGoal(GOAL);
	await expectSoon(
		async () => o.fake.started,
		(started) => started.length >= 1,
		"the goal started the team lead",
	);
	await o.fake.stop("m4");
}

describe("the prompt of the orchestrator model for a stop", SCENE, () => {
	it("holds [secret:NAME] for a vault value that the team lead printed, in its last response and in its Reading", async () => {
		const o = await open({ printed: TOKEN, onStop: () => "Noted." });
		await stopAfterGoal(o);
		const [stop] = await seenStops(o, 1);
		expect(stop?.block).not.toContain(TOKEN);
		expect(stop?.block.split(MARKER).length - 1).toBeGreaterThanOrEqual(2);
		expect(stop?.childId).toBe(CHILD_ID);
	});

	it("holds [secret] for a key value that the host holds itself", async () => {
		const o = await open({ printed: KEY_VALUE, onStop: () => "Noted." }, { OPENROUTER_API_KEY: KEY_VALUE }, ["OPENROUTER_API_KEY"]);
		await o.webGoal("Make the reader tests pass.");
		await expectSoon(
			async () => o.fake.started,
			(started) => started.length >= 1,
			"the goal started the team lead",
		);
		await o.fake.stop("m4");
		const [stop] = await seenStops(o, 1);
		expect(stop?.block).not.toContain(KEY_VALUE);
		expect(stop?.block).toContain("[secret]");
	});

	it("holds no value that a team lead printed with the characters of the quoting: & < > and a quote", async () => {
		const value = 'ab<cd&ef"gh>-9921';
		const o = await open({ printed: value, onStop: () => "Noted.", vault: { [vaultFile("SPECIAL_ONE")]: `${value}\n` } });
		await o.webGoal("Deploy with secret:SPECIAL_ONE.");
		await expectSoon(
			async () => o.fake.started,
			(started) => started.length >= 1,
			"the goal started the team lead",
		);
		await o.fake.stop("m4");
		const [stop] = await seenStops(o, 1);
		for (const form of [value, "ab&lt;cd&amp;ef", 'ab<cd&ef\\"gh>', "ab&lt;cd&amp;ef\\\"gh&gt;", "ab&lt;cd&amp;ef&quot;gh&gt;"]) expect(stop?.block).not.toContain(form);
		expect(stop?.block).toContain("[secret:SPECIAL_ONE]");
	});
});

describe("the store and the log", SCENE, () => {
	it("hold no vault value after a team lead printed one at a stop, and hold the marker instead", async () => {
		const o = await open({ printed: TOKEN, onStop: () => "Noted." });
		await stopAfterGoal(o);
		await expectSoon(
			() => o.state(),
			(state) => state.messages.some((message) => message.text.includes("Noted.")),
			"the orchestrator answered the stop",
		);
		await o.close();
		hosts.splice(hosts.indexOf(o), 1);
		const bytes = await o.storeBytes();
		expect(bytes).not.toContain(TOKEN);
		expect(bytes).toContain(MARKER);
		expect(o.logged.join("\n")).not.toContain(TOKEN);
	});
});

describe("a transcript read and an inspection", SCENE, () => {
	it("give the orchestrator [secret:NAME] for a vault value in the raw lines of the session file", async () => {
		const o = await open({ printed: TOKEN, onStop: (stop, index) => (index === 0 ? { name: "session_transcript", args: { childId: stop.childId } } : "Noted.") });
		await stopAfterGoal(o);
		const results = await expectSoon(
			() => o.toolResults(),
			(found) => found.length >= 2,
			"the orchestrator got the transcript",
		);
		const transcript = results[1] as string;
		expect(transcript).toContain("Deploy printed");
		expect(transcript).not.toContain(TOKEN);
		expect(transcript).toContain(MARKER);
	});

	it("give the orchestrator [secret:NAME] for a vault value in the answer of an inspection", async () => {
		const o = await open({
			printed: "nothing",
			pi: { exitCode: 0, stdout: `The deploy script sets the header to ${TOKEN}.\n` },
			onStop: (stop, index) => (index === 0 ? { name: "inspect_workspace", args: { childId: stop.childId, question: "Which header does the deploy set?" } } : "Noted."),
		});
		await stopAfterGoal(o);
		const results = await expectSoon(
			() => o.toolResults(),
			(found) => found.length >= 2,
			"the orchestrator got the inspection",
		);
		const inspection = results[1] as string;
		expect(inspection).toContain("The deploy script sets the header");
		expect(inspection).not.toContain(TOKEN);
		expect(inspection).toContain(MARKER);
	});
});

describe("the web page", SCENE, () => {
	it("shows [secret:NAME] in /api/state for a value in a message of the orchestrator", async () => {
		const o = await open({ printed: "nothing", onStop: () => `The team lead used ${TOKEN} for the deploy.` });
		await stopAfterGoal(o);
		const state = await expectSoon(
			() => o.state(),
			(found) => found.messages.some((message) => message.text.includes("The team lead used")),
			"the answer of the orchestrator shows on the page",
		);
		expect(JSON.stringify(state)).not.toContain(TOKEN);
		expect(state.messages.find((message) => message.text.includes("The team lead used"))?.text).toBe(`The team lead used ${MARKER} for the deploy.`);
	});

	it("shows [secret:NAME] for a value in the steer text of an attention item", async () => {
		const o = await open({
			printed: "nothing",
			replyAsk: true,
			onStop: (stop) => ({ name: "steer_team_lead", args: { childId: stop.childId, text: `Run it again with ${TOKEN}`, followsD1: false, readingHash: stop.readingHash } }),
		});
		await stopAfterGoal(o);
		const state = await expectSoon(
			() => o.state(),
			(found) => found.attention.length >= 1,
			"the blocked steer opened an item on the page",
		);
		expect(JSON.stringify(state)).not.toContain(TOKEN);
		expect(state.attention[0]?.text).toContain(MARKER);
	});
});

describe("Telegram", SCENE, () => {
	it("sends [secret:NAME] in the answer of the orchestrator about a job that started on Telegram", async () => {
		const o = await open({ printed: "nothing", onStop: () => `The team lead used ${TOKEN} for the deploy.` });
		await o.telegramGoal(GOAL);
		await o.fake.stop("m4");
		await expectSoon(
			async () => sentTo(o.telegram.sent, CHAT),
			(texts) => texts.some((text) => text.includes("The team lead used")),
			"the answer of the orchestrator reaches the chat",
		);
		await settle(300);
		const texts = sentTo(o.telegram.sent, CHAT);
		expect(texts.join("\n")).not.toContain(TOKEN);
		expect(texts.find((text) => text.includes("The team lead used"))).toBe(`The team lead used ${MARKER} for the deploy.`);
	});

	it("sends [secret:NAME] in the attention item of a steer that holds a value", async () => {
		const o = await open({
			printed: "nothing",
			replyAsk: true,
			onStop: (stop) => ({ name: "steer_team_lead", args: { childId: stop.childId, text: `Run it again with ${TOKEN}`, followsD1: false, readingHash: stop.readingHash } }),
		});
		await o.telegramGoal(GOAL);
		await o.fake.stop("m4");
		await expectSoon(
			async () => sentTo(o.telegram.sent, CHAT),
			(texts) => texts.some((text) => text.includes("Run it again with")),
			"the attention item reaches the chat",
		);
		await settle(300);
		const texts = sentTo(o.telegram.sent, CHAT);
		expect(texts.join("\n")).not.toContain(TOKEN);
		expect(texts.find((text) => text.includes("Run it again with"))).toContain(MARKER);
	});
});
