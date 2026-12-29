import { describe, expect, it } from "vitest";
import { fakeProcessPort } from "../test_support/process_port.ts";
import { SESSION_FILE, SESSION_LINES, SESSION_TEXT } from "../test_support/pi_session_file.ts";
import { loadSessionTranscript, type TranscriptRef } from "../test_support/stop_delivery_modules.ts";
import { safeReadArgv } from "../test_support/session_read_argv.ts";

const REF: TranscriptRef = { route: "R2a", machine: "lightning", sessionFile: SESSION_FILE };

// Ten bytes each, so that a byte limit of 25 holds two lines under either way of counting the line break.
const TEN = ["aaaaaaaaaa", "bbbbbbbbbb", "cccccccccc", "dddddddddd", "eeeeeeeeee"];
const TEN_FILE = "/tmp/priority-dev/ten.jsonl";
const tenPort = () => fakeProcessPort({ [TEN_FILE]: `${TEN.join("\n")}\n` });
const TEN_REF: TranscriptRef = { route: "R2a", sessionFile: TEN_FILE };

describe("sessionTranscript", () => {
	it("gives every raw line of the session file, in order, with no line break and no empty last line", async () => {
		const sessionTranscript = await loadSessionTranscript();
		const { port } = fakeProcessPort({ [SESSION_FILE]: SESSION_TEXT });
		const result = await sessionTranscript(port, REF);
		expect(result.lines).toEqual(SESSION_LINES);
		expect(result.truncated).toBe(false);
	});

	it("gives the same lines when the file has no final line break", async () => {
		const sessionTranscript = await loadSessionTranscript();
		const { port } = fakeProcessPort({ [SESSION_FILE]: SESSION_LINES.join("\n") });
		expect((await sessionTranscript(port, REF)).lines).toEqual(SESSION_LINES);
	});

	it("gives each line byte for byte: it does not parse the JSON and write it again", async () => {
		const sessionTranscript = await loadSessionTranscript();
		const odd = ['{"type":"message",   "id":"x1" ,"note":"Ünïcödé 日本語 \\u00e9"}', '{"type":"steer","message":"say \\"hi\\""}'];
		const { port } = fakeProcessPort({ [SESSION_FILE]: `${odd.join("\n")}\n` });
		expect((await sessionTranscript(port, REF)).lines).toEqual(odd);
	});

	it("reads the file through the process port with the safe read, in one run", async () => {
		const sessionTranscript = await loadSessionTranscript();
		const { port, calls } = fakeProcessPort({ [SESSION_FILE]: SESSION_TEXT });
		await sessionTranscript(port, REF);
		expect(calls.map((call) => call.argv)).toEqual([safeReadArgv(SESSION_FILE)]);
	});

	it("counts lines from 1 and takes `from` and `to` as inclusive", async () => {
		const sessionTranscript = await loadSessionTranscript();
		expect((await sessionTranscript(tenPort().port, TEN_REF, { from: 2, to: 3 })).lines).toEqual(["bbbbbbbbbb", "cccccccccc"]);
		expect((await sessionTranscript(tenPort().port, TEN_REF, { from: 1, to: 1 })).lines).toEqual(["aaaaaaaaaa"]);
	});

	it("reads to the end of the file when only `from` is given, and from the start when only `to` is given", async () => {
		const sessionTranscript = await loadSessionTranscript();
		expect((await sessionTranscript(tenPort().port, TEN_REF, { from: 4 })).lines).toEqual(["dddddddddd", "eeeeeeeeee"]);
		expect((await sessionTranscript(tenPort().port, TEN_REF, { to: 2 })).lines).toEqual(["aaaaaaaaaa", "bbbbbbbbbb"]);
	});

	it("gives no line for a range after the end of the file", async () => {
		const sessionTranscript = await loadSessionTranscript();
		expect(await sessionTranscript(tenPort().port, TEN_REF, { from: 6, to: 9 })).toEqual({ lines: [], truncated: false });
	});

	it("gives only the lines that contain the search text, as a plain case-sensitive match", async () => {
		const sessionTranscript = await loadSessionTranscript();
		const { port } = fakeProcessPort({ [SESSION_FILE]: SESSION_TEXT });
		const found = await sessionTranscript(port, REF, { search: "2 tests failed" });
		expect(found.lines).toEqual([SESSION_LINES[3]]);
		expect((await sessionTranscript(port, REF, { search: "2 TESTS FAILED" })).lines).toEqual([]);
		expect((await sessionTranscript(port, REF, { search: '"role":"assistant"' })).lines).toEqual([SESSION_LINES[2], SESSION_LINES[4]]);
	});

	it("matches the search text against the raw line, so a JSON escape in the file is part of the match", async () => {
		const sessionTranscript = await loadSessionTranscript();
		const steer = '{"type":"message","id":"s1","message":{"role":"user","content":"say \\"hi\\" now"}}';
		const { port } = fakeProcessPort({ [SESSION_FILE]: `${SESSION_LINES[0]}\n${steer}\n` });
		expect((await sessionTranscript(port, REF, { search: 'say \\"hi\\" now' })).lines).toEqual([steer]);
		expect((await sessionTranscript(port, REF, { search: 'say "hi" now' })).lines).toEqual([]);
	});

	it("cuts the range first and then searches inside it", async () => {
		const sessionTranscript = await loadSessionTranscript();
		const { port } = fakeProcessPort({ [SESSION_FILE]: SESSION_TEXT });
		const found = await sessionTranscript(port, REF, { from: 4, search: '"role":"assistant"' });
		expect(found.lines).toEqual([SESSION_LINES[4]]);
	});

	it("gives no line and truncated false when nothing matches", async () => {
		const sessionTranscript = await loadSessionTranscript();
		const { port } = fakeProcessPort({ [SESSION_FILE]: SESSION_TEXT });
		expect(await sessionTranscript(port, REF, { search: "no such text anywhere" })).toEqual({ lines: [], truncated: false });
	});

	it("stops before the line that would pass maxBytes, keeps the earliest lines, and says truncated", async () => {
		const sessionTranscript = await loadSessionTranscript();
		const result = await sessionTranscript(tenPort().port, TEN_REF, { maxBytes: 25 });
		expect(result).toEqual({ lines: ["aaaaaaaaaa", "bbbbbbbbbb"], truncated: true });
	});

	it("says truncated false when every line fits in maxBytes", async () => {
		const sessionTranscript = await loadSessionTranscript();
		const result = await sessionTranscript(tenPort().port, TEN_REF, { maxBytes: 1000 });
		expect(result).toEqual({ lines: TEN, truncated: false });
	});

	it("counts bytes, not characters", async () => {
		const sessionTranscript = await loadSessionTranscript();
		const wide = ["日本語日本語", "日本語日本語", "日本語日本語"]; // 18 bytes each, 6 characters each
		const { port } = fakeProcessPort({ [TEN_FILE]: `${wide.join("\n")}\n` });
		const result = await sessionTranscript(port, TEN_REF, { maxBytes: 40 });
		expect(result).toEqual({ lines: [wide[0], wide[1]], truncated: true });
	});

	it("applies maxBytes to the lines that the range and the search kept", async () => {
		const sessionTranscript = await loadSessionTranscript();
		const mixed = ["xx-aaaaaaaa", "yy-bbbbbbbb", "xx-cccccccc", "xx-dddddddd"]; // 11 bytes each
		const { port } = fakeProcessPort({ [TEN_FILE]: `${mixed.join("\n")}\n` });
		const result = await sessionTranscript(port, TEN_REF, { search: "xx-", maxBytes: 25 });
		expect(result).toEqual({ lines: ["xx-aaaaaaaa", "xx-cccccccc"], truncated: true });
	});

	it("rejects when the session file cannot be read", async () => {
		const sessionTranscript = await loadSessionTranscript();
		const { port } = fakeProcessPort({});
		await expect(sessionTranscript(port, REF)).rejects.toThrow();
	});

	it("rejects a ref with no session file, and runs nothing", async () => {
		const sessionTranscript = await loadSessionTranscript();
		const { port, calls } = fakeProcessPort({ [SESSION_FILE]: SESSION_TEXT });
		await expect(sessionTranscript(port, { route: "R1", conversationId: "42" })).rejects.toThrow();
		expect(calls).toHaveLength(0);
	});
});
