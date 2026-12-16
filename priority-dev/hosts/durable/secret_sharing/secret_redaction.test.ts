import { describe, expect, it } from "vitest";
import { KEY_VALUE, loadCreateRedactor, OTHER_VALUE, TOKEN } from "../test_support/secret_sharing_modules.ts";

// Slice 24, Secrets by name: the Redactor turns each secret value of 8 or more characters into a marker.

describe("redact", () => {
	it("turns the value of a named secret into [secret:NAME], and every occurrence of it", async () => {
		const redactor = (await loadCreateRedactor())({ env: {}, keyNames: [] });
		redactor.add([{ name: "API_TOKEN", value: TOKEN }]);
		expect(redactor.redact(`first ${TOKEN}, then ${TOKEN}.`)).toBe("first [secret:API_TOKEN], then [secret:API_TOKEN].");
	});

	it("turns a bare value (a host key value) into [secret]", async () => {
		const redactor = (await loadCreateRedactor())({ env: {}, keyNames: [] });
		redactor.add([KEY_VALUE]);
		expect(redactor.redact(`key=${KEY_VALUE}`)).toBe("key=[secret]");
	});

	it("keeps each value under its own name when it holds several", async () => {
		const redactor = (await loadCreateRedactor())({ env: {}, keyNames: [] });
		redactor.add([{ name: "API_TOKEN", value: TOKEN }]);
		redactor.add([{ name: "DB_PASSWORD", value: OTHER_VALUE }]);
		expect(redactor.redact(`${OTHER_VALUE} and ${TOKEN}`)).toBe("[secret:DB_PASSWORD] and [secret:API_TOKEN]");
	});

	it("leaves a value of 7 characters alone and redacts one of 8", async () => {
		const redactor = (await loadCreateRedactor())({ env: {}, keyNames: [] });
		redactor.add([
			{ name: "SHORT_ONE", value: "abc1234" },
			{ name: "LONG_ONE", value: "abc12345" },
		]);
		expect(redactor.redact("a abc1234 b abc12345 c")).toBe("a abc1234 b [secret:LONG_ONE] c");
	});

	it("leaves a text with no secret unchanged", async () => {
		const redactor = (await loadCreateRedactor())({ env: {}, keyNames: [] });
		redactor.add([{ name: "API_TOKEN", value: TOKEN }]);
		expect(redactor.redact("The tests pass.")).toBe("The tests pass.");
		expect(redactor.redact("")).toBe("");
	});

	it("redacts the longer value when one value holds another", async () => {
		const redactor = (await loadCreateRedactor())({ env: {}, keyNames: [] });
		redactor.add([{ name: "SHORT_PART", value: "abcdefgh" }]);
		redactor.add([{ name: "LONG_PART", value: "abcdefghij" }]);
		expect(redactor.redact("abcdefghij")).toBe("[secret:LONG_PART]");
		expect(redactor.redact("abcdefgh")).toBe("[secret:SHORT_PART]");
	});

	it("matches a value as plain text, whatever characters it holds", async () => {
		const redactor = (await loadCreateRedactor())({ env: {}, keyNames: [] });
		redactor.add([{ name: "ODD_ONE", value: "a.b*c+d?(e)$&[f]" }]);
		expect(redactor.redact("x a.b*c+d?(e)$&[f] y")).toBe("x [secret:ODD_ONE] y");
		expect(redactor.redact("x aXbbbcd(e) y")).toBe("x aXbbbcd(e) y");
	});

	it("redacts the form that a value takes inside a JSON string, as in a session file line", async () => {
		const redactor = (await loadCreateRedactor())({ env: {}, keyNames: [] });
		const value = 'pa"ss\\word-77';
		redactor.add([{ name: "QUOTED_ONE", value }]);
		const line = JSON.stringify({ text: `printed ${value}` });
		expect(redactor.redact(line)).not.toContain("pa\\\"ss");
		expect(redactor.redact(line)).toContain("[secret:QUOTED_ONE]");
	});

	it("keeps the values of earlier add calls", async () => {
		const redactor = (await loadCreateRedactor())({ env: {}, keyNames: [] });
		redactor.add([{ name: "API_TOKEN", value: TOKEN }]);
		redactor.add([KEY_VALUE]);
		expect(redactor.redact(`${TOKEN} ${KEY_VALUE}`)).toBe("[secret:API_TOKEN] [secret]");
	});

	it("gives the same text when it redacts a redacted text again", async () => {
		const redactor = (await loadCreateRedactor())({ env: {}, keyNames: [] });
		redactor.add([{ name: "API_TOKEN", value: TOKEN }]);
		const once = redactor.redact(`token ${TOKEN}`);
		expect(redactor.redact(once)).toBe(once);
	});
});

describe("host key values", () => {
	it("holds the value of each key name that the environment sets, as [secret]", async () => {
		const createRedactor = await loadCreateRedactor();
		const redactor = createRedactor({ env: { OPENROUTER_API_KEY: KEY_VALUE, ANOTHER_KEY: OTHER_VALUE, UNLISTED: TOKEN }, keyNames: ["OPENROUTER_API_KEY", "ANOTHER_KEY", "NOT_SET_AT_ALL"] });
		expect(redactor.redact(`${KEY_VALUE} ${OTHER_VALUE}`)).toBe("[secret] [secret]");
		expect(redactor.redact(`not a key: ${TOKEN}`)).toBe(`not a key: ${TOKEN}`);
	});

	it("ignores a key value of fewer than 8 characters", async () => {
		const redactor = (await loadCreateRedactor())({ env: { OPENROUTER_API_KEY: "short" }, keyNames: ["OPENROUTER_API_KEY"] });
		expect(redactor.redact("a short key")).toBe("a short key");
	});
});

describe("the default key names", () => {
	it("hold the model keys, the Telegram bot token, and the web page token of the environment, as [secret]", async () => {
		const env = { OPENROUTER_API_KEY: "or-key-1a2b3c4d5e", OLLAMA_API_KEY: "ol-key-5e4d3c2b1a", TELEGRAM_BOT_TOKEN: "123456:tg-bot-token-AAF", WEB_PAGE_TOKEN: "web-page-token-77d1ab", UNLISTED_TOKEN: "unlisted-value-9911" };
		const redactor = (await loadCreateRedactor())({ env });
		for (const name of ["OPENROUTER_API_KEY", "OLLAMA_API_KEY", "TELEGRAM_BOT_TOKEN", "WEB_PAGE_TOKEN"] as const) expect(redactor.redact(`key=${env[name]}`), name).toBe("key=[secret]");
		expect(redactor.redact(`not a key: ${env.UNLISTED_TOKEN}`)).toBe(`not a key: ${env.UNLISTED_TOKEN}`);
	});
});
