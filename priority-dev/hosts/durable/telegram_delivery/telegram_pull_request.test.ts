import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { CHAT, loadCreateRedactor, type OpenedSecretHost, openSecretHost, seenStops, vaultFile } from "../test_support/secret_sharing_modules.ts";
import { expectSoon, sentTo } from "../test_support/telegram_delivery_modules.ts";

// Slice 28, Team leads push and open pull requests: the pull request link of a team lead reaches the engineer's Telegram chat once. The same text holds
// the token value, which is replaced by its marker, and the URL stays as it is. The tests run offline over the fake Telegram port, as the Telegram
// tests of slice 24 do. The token is a vault value: the host learns it when it starts, as it learns every vault file.

const TOKEN_NAME = "GITHUB_PERSONAL_ACCESS_TOKEN";
const TOKEN = "ghp_fine_grained_7c2e9d41b8";
const MARKER = `[secret:${TOKEN_NAME}]`;
const PR = "https://github.com/acme/app/pull/7";
const GOAL = "Fix the failing build in repo:acme/app.";
const SCENE = { timeout: 40_000 };
// The outbox polls on the real clock and has no event for "nothing else was sent", so the test waits a real interval before it checks for a second send.
const settle = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

let dir: string;
let storeFile: string;
const hosts: OpenedSecretHost[] = [];

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "telegram-pull-request-"));
	storeFile = join(dir, "store.sqlite");
});

afterEach(async () => {
	for (const host of hosts.splice(0)) await host.close();
	await rm(dir, { recursive: true, force: true });
});

async function open(printed: string, onStop: () => string) {
	const redactor = (await loadCreateRedactor())({ env: {}, keyNames: [] });
	const host = await openSecretHost({ storeFile, redactor, printed, onStop, vault: { [vaultFile(TOKEN_NAME)]: `${TOKEN}\n` } });
	hosts.push(host);
	return host;
}

describe("a pull request link of a team lead, on Telegram", SCENE, () => {
	it("reaches the engineer's chat once, with the URL as it is and the token value replaced by its marker", async () => {
		const o = await open("nothing", () => `Opened ${PR} with ${TOKEN}.`);
		await o.telegramGoal(GOAL);
		await o.fake.stop("m4");
		await expectSoon(
			async () => sentTo(o.telegram.sent, CHAT),
			(texts) => texts.some((text) => text.includes(PR)),
			"the pull request link reaches the chat",
		);
		await settle(500);
		const texts = sentTo(o.telegram.sent, CHAT);
		expect(texts.filter((text) => text.includes(PR))).toEqual([`Opened ${PR} with ${MARKER}.`]);
		expect(texts.join("\n")).not.toContain(TOKEN);
	});

	it("is in the stop reading that the orchestrator gets: the URL as it is, and no token value", async () => {
		const o = await open(`${PR} and ${TOKEN}`, () => "Noted.");
		await o.telegramGoal(GOAL);
		await o.fake.stop("m4");
		const [stop] = await seenStops(o, 1);
		expect(stop?.block).toContain(PR);
		expect(stop?.block).not.toContain(TOKEN);
		expect(stop?.block).toContain(MARKER);
	});

	it("is redacted by the host with the URL left as it is and the token value replaced, in one text", async () => {
		const o = await open("nothing", () => "Noted.");
		expect(o.host.redact(`Opened ${PR} with ${TOKEN}.`)).toBe(`Opened ${PR} with ${MARKER}.`);
	});
});
