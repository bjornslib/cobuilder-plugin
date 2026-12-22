import { describe, expect, it } from "vitest";
import { fakeProcessPort } from "../test_support/process_port.ts";
import { dotenvValues } from "./secret_vault.ts";
import { loadReadVaultSecrets, loadSecretNames, OTHER_NAME, OTHER_VALUE, TOKEN, TOKEN_NAME, VAULT_DIR, VAULT_FILES, vaultFile } from "../test_support/secret_sharing_modules.ts";

// Slice 24, Secrets by name: a goal or a steer names a vault secret as secret:NAME.

describe("secretNames", () => {
	it("gives the NAME of each secret:NAME in the text, once each, in the order of first use", async () => {
		const secretNames = await loadSecretNames();
		expect(secretNames("Deploy with secret:API_TOKEN, then secret:DB_PASSWORD, then secret:API_TOKEN again.")).toEqual(["API_TOKEN", "DB_PASSWORD"]);
	});

	it("gives nothing for a text that names no secret", async () => {
		const secretNames = await loadSecretNames();
		expect(secretNames("Make the reader tests pass.")).toEqual([]);
		expect(secretNames("")).toEqual([]);
	});

	it("takes a NAME of capitals, digits, and underscores that starts with a capital, and no other", async () => {
		const secretNames = await loadSecretNames();
		expect(secretNames("secret:A1_B2")).toEqual(["A1_B2"]);
		expect(secretNames("secret:token")).toEqual([]);
		expect(secretNames("secret:Api_Token")).toEqual([]);
		expect(secretNames("secret:9LIVES")).toEqual([]);
		expect(secretNames("secret:_HIDDEN")).toEqual([]);
	});

	it("ends a NAME at punctuation and at a line break", async () => {
		const secretNames = await loadSecretNames();
		expect(secretNames("Use (secret:API_TOKEN), and secret:DB_PASSWORD.\nsecret:THIRD_ONE")).toEqual(["API_TOKEN", "DB_PASSWORD", "THIRD_ONE"]);
	});
});

describe("readVaultSecrets", () => {
	it("reads each named file of the vault with cat, and no other file", async () => {
		const readVaultSecrets = await loadReadVaultSecrets();
		const machine = fakeProcessPort({ ...VAULT_FILES });
		const result = await readVaultSecrets(machine.port, { vaultDir: VAULT_DIR, names: [TOKEN_NAME] });
		expect(result).toEqual({ values: { [TOKEN_NAME]: TOKEN }, missing: [] });
		expect(machine.calls.map((call) => call.argv)).toEqual([["cat", vaultFile(TOKEN_NAME)]]);
	});

	it("gives the value without the final line break of its file", async () => {
		const readVaultSecrets = await loadReadVaultSecrets();
		const machine = fakeProcessPort({ [vaultFile("TWO_LINES")]: "first\nsecond\n", [vaultFile("NO_BREAK")]: "bare-value-1234" });
		const result = await readVaultSecrets(machine.port, { vaultDir: VAULT_DIR, names: ["TWO_LINES", "NO_BREAK"] });
		expect(result.values).toEqual({ TWO_LINES: "first\nsecond", NO_BREAK: "bare-value-1234" });
	});

	it("lists a name that the vault does not hold as missing, and still gives the others", async () => {
		const readVaultSecrets = await loadReadVaultSecrets();
		const machine = fakeProcessPort({ ...VAULT_FILES });
		const result = await readVaultSecrets(machine.port, { vaultDir: VAULT_DIR, names: [TOKEN_NAME, "NOT_THERE", OTHER_NAME] });
		expect(result.missing).toEqual(["NOT_THERE"]);
		expect(result.values).toEqual({ [TOKEN_NAME]: TOKEN, [OTHER_NAME]: OTHER_VALUE });
	});

	it("runs nothing for no names", async () => {
		const readVaultSecrets = await loadReadVaultSecrets();
		const machine = fakeProcessPort({ ...VAULT_FILES });
		expect(await readVaultSecrets(machine.port, { vaultDir: VAULT_DIR, names: [] })).toEqual({ values: {}, missing: [] });
		expect(machine.calls).toEqual([]);
	});
});

describe("dotenvValues", () => {
	it("gives no value for a model setting of the host: a model name is not a secret", () => {
		expect(dotenvValues("PRIORITY_TEAM_LEAD_MODEL=openrouter/a/b\nexport PRIORITY_STOP_READER_MODEL=openrouter/c/d\nA_KEY=key-value-1\n")).toEqual(["key-value-1"]);
	});
});
