import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { expectSoon, sentTo } from "../test_support/telegram_delivery_modules.ts";
import {
	CHAT,
	loadCreateRedactor,
	OTHER_NAME,
	OTHER_VALUE,
	type OpenedSecretHost,
	openSecretHost,
	type Redactor,
	type SecretHostOptions,
	seenStops,
	TOKEN,
	TOKEN_NAME,
	VAULT_DIR,
} from "../test_support/secret_sharing_modules.ts";

// Slice 24, Secrets by name: when the host starts, its redactor learns every value of the vault and of the .env on the machine of the team leads,
// through the process port. A value that no goal named is then redacted too, on the four surfaces. The tests run offline, as in secret_vault_start.test.ts.
// The vault listing is `ls <vaultDir>` (or `find <vaultDir>`) on the fake machine, and the .env is `cat <launch.envFile>`.

const SCENE = { timeout: 40_000 };
const ENV_FILE = "/home/lightning/priority-dev-vision/.env";
const LAUNCH = { vaultDir: VAULT_DIR, modelKeyEnv: ["OPENROUTER_API_KEY"], envFile: ENV_FILE, piPath: "/home/lightning/priority-dev-vision/pi-cli/node_modules/.bin/pi" };
const MODEL_KEY = "or-v1-4c9be07a55d1e8";
const EXTRA_VALUE = "extra-env-value-6671aa90";
const ENV_TEXT = ["# the keys of the team leads", `OPENROUTER_API_KEY=${MODEL_KEY}`, `export EXTRA_TOKEN="${EXTRA_VALUE}"`, "SHORT=abc", ""].join("\n");
const VAULT_MARKER = `[secret:${OTHER_NAME}]`;

let dir: string;
const hosts: OpenedSecretHost[] = [];

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "secret-at-start-"));
});

afterEach(async () => {
	for (const host of hosts.splice(0)) await host.close();
	await rm(dir, { recursive: true, force: true });
});

/** A host with a launch setting and a `.env`, on a fresh redactor that holds no host key from its own environment. */
async function open(o: Omit<SecretHostOptions, "storeFile" | "redactor">): Promise<{ o: OpenedSecretHost; redactor: Redactor }> {
	const redactor = (await loadCreateRedactor())({ env: {}, keyNames: [] });
	const host = await openSecretHost({ storeFile: join(dir, "store.sqlite"), redactor, launch: LAUNCH, envText: ENV_TEXT, ...o });
	hosts.push(host);
	return { o: host, redactor };
}

/** A plain goal that names no secret starts the team lead, and the team lead stops with its output in its session file. */
async function stopAfterPlainGoal(o: OpenedSecretHost) {
	await o.webGoal("Make the reader tests pass.");
	await expectSoon(
		async () => o.fake.started,
		(started) => started.length >= 1,
		"the goal started the team lead",
	);
	await o.fake.stop("m4");
}

describe("the redactor when the host has started", SCENE, () => {
	it("holds every vault value as [secret:NAME] and every .env value as [secret], before any team lead starts", async () => {
		const { o, redactor } = await open({ onStop: () => "Noted." });
		expect(o.fake.started).toEqual([]);
		const text = `${TOKEN} ${OTHER_VALUE} ${MODEL_KEY} ${EXTRA_VALUE}`;
		const shown = `[secret:${TOKEN_NAME}] ${VAULT_MARKER} [secret] [secret]`;
		expect(redactor.redact(text)).toBe(shown);
		expect(o.host.redact(text)).toBe(shown);
	});

	it("holds no .env value of fewer than 8 characters, and no comment or key name", async () => {
		const { redactor } = await open({ onStop: () => "Noted." });
		expect(redactor.redact("abc SHORT OPENROUTER_API_KEY EXTRA_TOKEN")).toBe("abc SHORT OPENROUTER_API_KEY EXTRA_TOKEN");
	});

	it("starts when the vault folder and the .env file are missing on the machine", async () => {
		const { o, redactor } = await open({ onStop: () => "Noted.", vault: {}, envText: undefined });
		await o.webGoal("Make the reader tests pass.");
		await expectSoon(
			async () => o.fake.started,
			(started) => started.length >= 1,
			"the goal started the team lead",
		);
		expect(redactor.redact(TOKEN)).toBe(TOKEN);
	});
});

describe("a value that no goal named", SCENE, () => {
	it("is [secret:NAME] in the prompt of the orchestrator model for a stop that printed a vault value", async () => {
		const { o } = await open({ printed: OTHER_VALUE, onStop: () => "Noted." });
		await stopAfterPlainGoal(o);
		const [stop] = await seenStops(o, 1);
		expect(stop?.block).not.toContain(OTHER_VALUE);
		expect(stop?.block).toContain(VAULT_MARKER);
	});

	it("is [secret] in the prompt of the orchestrator model for a stop that printed a .env value", async () => {
		const { o } = await open({ printed: EXTRA_VALUE, onStop: () => "Noted." });
		await stopAfterPlainGoal(o);
		const [stop] = await seenStops(o, 1);
		expect(stop?.block).not.toContain(EXTRA_VALUE);
		expect(stop?.block).toContain("[secret]");
	});

	it("is redacted in a transcript read", async () => {
		const { o } = await open({ printed: OTHER_VALUE, onStop: (stop, index) => (index === 0 ? { name: "session_transcript", args: { childId: stop.childId } } : "Noted.") });
		await stopAfterPlainGoal(o);
		const results = await expectSoon(
			() => o.toolResults(),
			(found) => found.length >= 2,
			"the orchestrator got the transcript",
		);
		expect(results[1]).toContain("Deploy printed");
		expect(results[1]).not.toContain(OTHER_VALUE);
		expect(results[1]).toContain(VAULT_MARKER);
	});

	it("is redacted in the answer of an inspection", async () => {
		const { o } = await open({
			printed: "nothing",
			pi: { exitCode: 0, stdout: `The deploy script sets ${EXTRA_VALUE} and ${OTHER_VALUE}.\n` },
			onStop: (stop, index) => (index === 0 ? { name: "inspect_workspace", args: { childId: stop.childId, question: "What does the deploy set?" } } : "Noted."),
		});
		await stopAfterPlainGoal(o);
		const results = await expectSoon(
			() => o.toolResults(),
			(found) => found.length >= 2,
			"the orchestrator got the inspection",
		);
		expect(results[1]).toContain("The deploy script sets");
		expect(results[1]).not.toContain(EXTRA_VALUE);
		expect(results[1]).not.toContain(OTHER_VALUE);
		expect(results[1]).toContain(`[secret] and ${VAULT_MARKER}.`);
	});

	it("is redacted in /api/state and in the store", async () => {
		const { o } = await open({ printed: "nothing", onStop: () => `The team lead used ${OTHER_VALUE} and ${EXTRA_VALUE}.` });
		await stopAfterPlainGoal(o);
		const state = await expectSoon(
			() => o.state(),
			(found) => found.messages.some((message) => message.text.includes("The team lead used")),
			"the answer of the orchestrator shows on the page",
		);
		expect(JSON.stringify(state)).not.toContain(OTHER_VALUE);
		expect(JSON.stringify(state)).not.toContain(EXTRA_VALUE);
		expect(state.messages.find((message) => message.text.includes("The team lead used"))?.text).toBe(`The team lead used ${VAULT_MARKER} and [secret].`);
		await o.close();
		hosts.splice(hosts.indexOf(o), 1);
		const bytes = await o.storeBytes();
		expect(bytes).not.toContain(OTHER_VALUE);
		expect(bytes).not.toContain(EXTRA_VALUE);
	});

	it("is redacted in a Telegram message", async () => {
		const { o } = await open({ printed: "nothing", onStop: () => `The team lead used ${OTHER_VALUE} and ${EXTRA_VALUE}.` });
		await o.telegramGoal("Make the reader tests pass.");
		await o.fake.stop("m4");
		const texts = await expectSoon(
			async () => sentTo(o.telegram.sent, CHAT),
			(found) => found.some((text) => text.includes("The team lead used")),
			"the answer of the orchestrator reaches the chat",
		);
		expect(texts.join("\n")).not.toContain(OTHER_VALUE);
		expect(texts.join("\n")).not.toContain(EXTRA_VALUE);
		expect(texts.find((text) => text.includes("The team lead used"))).toBe(`The team lead used ${VAULT_MARKER} and [secret].`);
	});
});
