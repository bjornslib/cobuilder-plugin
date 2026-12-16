import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { CHILD_ID } from "../test_support/steer_gate_modules.ts";
import { expectSoon } from "../test_support/telegram_delivery_modules.ts";
import { loadCreateRedactor, OTHER_NAME, OTHER_VALUE, type OpenedSecretHost, openSecretHost, type Redactor, TOKEN, TOKEN_NAME, vaultFile } from "../test_support/secret_sharing_modules.ts";

// Slice 24, Secrets by name: start_team_lead checks the vault on the team lead machine, and the host learns the values of the secrets that it names.
// The tests run offline: the fake route, a fake machine with a vault, a scripted orchestrator model, and the real oversight host.

const SCENE = { timeout: 40_000 };

let dir: string;
let storeFile: string;
let redactor: Redactor;
const hosts: OpenedSecretHost[] = [];

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "secret-vault-start-"));
	storeFile = join(dir, "store.sqlite");
	redactor = (await loadCreateRedactor())({ env: {}, keyNames: [] });
});

afterEach(async () => {
	for (const host of hosts.splice(0)) await host.close();
	await rm(dir, { recursive: true, force: true });
});

async function open() {
	const o = await openSecretHost({ storeFile, redactor, onStop: () => "Noted." });
	hosts.push(o);
	return o;
}

// The host reads the whole vault when it starts (secret_vault_at_start.test.ts), so the reads here are the ones after that.
const vaultReads = (o: OpenedSecretHost) => o.portCalls.slice(o.startCalls).filter((call) => call.argv[0] === "cat" && (call.argv[1] ?? "").includes("/vault/")).map((call) => call.argv[1]);

/** The text of the first tool result of the orchestrator, which is the result of start_team_lead. */
const firstResult = (o: OpenedSecretHost) =>
	expectSoon(
		() => o.toolResults(),
		(results) => results.length >= 1,
		"the orchestrator got the result of start_team_lead",
	).then((results) => results[0] as string);

describe("start_team_lead with secrets", SCENE, () => {
	it("reads only the vault files that the goal names, starts the team lead, and teaches the redactor the values", async () => {
		const o = await open();
		await o.webGoal(`Deploy the site with secret:${TOKEN_NAME} and nothing else.`);
		const result = await firstResult(o);
		expect(result).toContain(`started: ${CHILD_ID}`);
		expect(o.fake.started).toEqual([`Deploy the site with secret:${TOKEN_NAME} and nothing else.`]);
		expect(vaultReads(o)).toEqual([vaultFile(TOKEN_NAME)]);
		expect(redactor.redact(`the token is ${TOKEN}`)).toBe(`the token is [secret:${TOKEN_NAME}]`);
		expect(o.host.redact(`the token is ${TOKEN}`)).toBe(`the token is [secret:${TOKEN_NAME}]`);
	});

	it("learns the values of each secret that a goal names", async () => {
		const o = await open();
		await o.webGoal(`Use secret:${TOKEN_NAME} and secret:${OTHER_NAME}.`);
		await firstResult(o);
		expect(redactor.redact(`${TOKEN} ${OTHER_VALUE}`)).toBe(`[secret:${TOKEN_NAME}] [secret:${OTHER_NAME}]`);
	});

	it("fails the start with a result that names a secret that the vault does not hold, and starts no team lead", async () => {
		const o = await open();
		await o.webGoal(`Deploy with secret:NOT_IN_THE_VAULT and secret:${TOKEN_NAME}.`);
		const result = await firstResult(o);
		expect(result).toContain("started: none");
		expect(result).toContain("NOT_IN_THE_VAULT");
		expect(o.fake.started).toEqual([]);
		expect(await o.state().then((state) => state.teamLeads)).toEqual([]);
	});

	it("reads no vault file for a goal that names no secret", async () => {
		const o = await open();
		await o.webGoal("Make the reader tests pass.");
		const result = await firstResult(o);
		expect(result).toContain(`started: ${CHILD_ID}`);
		expect(vaultReads(o)).toEqual([]);
	});
});
