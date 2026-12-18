import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { exportOf } from "../test_support/host_modules.ts";
import { loadCreateRedactor, type OpenedSecretHost, openSecretHost, seenStops, vaultFile } from "../test_support/secret_sharing_modules.ts";
import { expectSoon } from "../test_support/telegram_delivery_modules.ts";

// Slice 28, Team leads push and open pull requests: a repo job gets GITHUB_PERSONAL_ACCESS_TOKEN by name, and its goal names no secret. The host still
// holds the token value (it learns the vault when it starts), so no surface of the host shows it: the run log, the store, the web page, and the conversation
// view. The tests run offline, as secret_redaction_surfaces.test.ts does.

type ConversationRoute = (
	method: string | undefined,
	url: string,
	o: { host: OpenedSecretHost["host"]; storeFile: string; redact?: (text: string) => string },
) => Promise<{ status: number; body: unknown } | null>;
const loadConversationRoute = () => exportOf<ConversationRoute>("../conversation_view/conversation_route.ts", "conversationView");

const TOKEN_NAME = "GITHUB_PERSONAL_ACCESS_TOKEN";
const TOKEN = "ghp_fine_grained_7c2e9d41b8";
const MARKER = `[secret:${TOKEN_NAME}]`;
const GOAL = "Fix the failing build in repo:acme/app.";
const SCENE = { timeout: 40_000 };

let dir: string;
let storeFile: string;
const hosts: OpenedSecretHost[] = [];

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "secret-repo-job-"));
	storeFile = join(dir, "store.sqlite");
});

afterEach(async () => {
	for (const host of hosts.splice(0)) await host.close();
	await rm(dir, { recursive: true, force: true });
});

async function openRepoJob(): Promise<OpenedSecretHost> {
	const redactor = (await loadCreateRedactor())({ env: {}, keyNames: [] });
	const host = await openSecretHost({ storeFile, redactor, printed: TOKEN, onStop: () => "Noted.", vault: { [vaultFile(TOKEN_NAME)]: `${TOKEN}\n` } });
	hosts.push(host);
	return host;
}

/** Every text that the conversation view returns: the list of the conversations, and the entries of each one. */
async function conversationViewText(o: OpenedSecretHost): Promise<string> {
	const route = await loadConversationRoute();
	const view = { host: o.host, storeFile, redact: o.host.redact };
	const list = await route("GET", "/api/conversations", view);
	const ids = list?.body as { id: string }[];
	const bodies = [JSON.stringify(list?.body)];
	for (const { id } of ids) bodies.push(JSON.stringify((await route("GET", `/api/conversation/${id}`, view))?.body));
	return bodies.join("\n");
}

describe("a repo job whose team lead prints the token", SCENE, () => {
	it("shows no token value in the web page, the conversation view, the run log, or the store, and shows the marker", async () => {
		const o = await openRepoJob();
		await o.webGoal(GOAL);
		await expectSoon(
			async () => o.fake.started,
			(started) => started.length >= 1,
			"the goal started the team lead",
		);
		await o.fake.stop("m4");
		await seenStops(o, 1);
		await expectSoon(
			() => o.state(),
			(state) => state.messages.some((message) => message.text.includes("Noted.")),
			"the orchestrator answered the stop",
		);
		const page = JSON.stringify(await o.state());
		const view = await conversationViewText(o);
		const log = o.logged.join("\n");
		await o.close();
		hosts.splice(hosts.indexOf(o), 1);
		const store = await o.storeBytes();
		for (const [surface, text] of Object.entries({ page, view, log, store })) expect(text, surface).not.toContain(TOKEN);
		expect(view, "the conversation view shows the marker").toContain(MARKER);
		expect(store, "the store holds the marker").toContain(MARKER);
	});
});
