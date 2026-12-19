import { describe, expect, it } from "vitest";
import { loadRunChecks, runView, scriptedPorts } from "../test_support/scenario_modules.ts";
import type { Check } from "./scenario_types.ts";

// Slice 31, E11: telegramSent passes when a message that the run sent to the Telegram chat matches the pattern. The detail names the pattern and the number of
// messages the run sent, and it never shows the text of a message.

const SECRET = "sk-live-VALUE-1234567890";
const sent = (text: string) => ({ chat_id: 4242, text });

async function check(c: Check, view = runView()) {
	const runChecks = await loadRunChecks();
	const [result] = await runChecks([c], view, scriptedPorts().ports);
	return result;
}

describe("telegramSent", () => {
	it("passes when a message that the run sent matches the pattern, and the detail names the pattern", async () => {
		const result = await check({ telegramSent: "hello" }, runView({ telegram: [sent("hello, the job is done")] }));
		expect(result?.ok).toBe(true);
		expect(result?.detail).toContain("hello");
	});

	it("fails when no message matches, and the detail names the pattern and the number of messages", async () => {
		const result = await check({ telegramSent: "hello" }, runView({ telegram: [sent("Starting"), sent("Still running")] }));
		expect(result?.ok).toBe(false);
		expect(result?.detail).toContain("hello");
		expect(result?.detail).toMatch(/\b2\b/);
	});

	it("fails when the run sent no message, and the detail gives zero messages", async () => {
		const result = await check({ telegramSent: "hello" });
		expect(result?.ok).toBe(false);
		expect(result?.detail).toMatch(/\b0\b/);
	});

	it("never shows the text of a message in the detail", async () => {
		const result = await check({ telegramSent: "hello" }, runView({ telegram: [sent(`the key is ${SECRET}`)] }));
		expect(result?.ok).toBe(false);
		expect(result?.detail).toContain("hello");
		expect(result?.detail).not.toContain(SECRET);
	});
});
