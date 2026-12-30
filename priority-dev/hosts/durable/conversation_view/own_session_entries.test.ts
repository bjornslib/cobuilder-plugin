// openrig-borrowings slice 25: the own session of a team lead. The team lead writes this file, so every case here is one that it can make.
//
// Contract:
//   session.entries(text, fromLine) of the coding harness adapter gives `{ entries, lines }`. `lines` counts the complete lines of `text`, the ones that
//   end with LF. `entries` are those of the complete lines after the first `fromLine`. A user message is kind `input`, a text block of the lead is kind
//   `assistant`, a tool call is kind `tool-call` with `tool` and the JSON of its arguments as `text`, and a tool result is kind `tool-result` with `tool`.
//   Thinking gives no entry.
//   createOwnSessionReader(ports, session)(childId, file) gives `{ entries, note? }` in the order of the file, with `n` from 1. It rejects, with the cause,
//   when the safe read of slice 10 refuses the file. A second call moves only what is new, and a changed file is read again.
import { randomBytes } from "node:crypto";
import { rmSync, symlinkSync } from "node:fs";
import { appendFile, mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { ProcessPort } from "../../../core/host_ports.ts";
import type { SessionReader } from "../coding_harness/coding_harness.ts";
import { piSession } from "../coding_harness/pi/pi_session.ts";
import { exportOf } from "../test_support/host_modules.ts";
import { linkedSession, SECRET } from "../test_support/linked_session.ts";
import { callLine, headerLine, manySaid, piLine, resultLine, saidLine, sessionOf, timeOf, userLine } from "../test_support/own_session_file.ts";
import { HAS_GNU_DD, realPort, writeProgram } from "../test_support/real_machine.ts";

type Entry = { n: number; kind: string; tool?: string; text: string; time: number };
type OwnSession = { entries: Entry[]; note?: string };
type Read = (childId: string, file: string) => Promise<OwnSession>;
type Create = (ports: ProcessPort, session: SessionReader) => Read;
type Parse = (text: string, fromLine: number) => { entries: Entry[]; lines: number };

const create = () => exportOf<Create>("../conversation_view/own_session_entries.ts", "createOwnSessionReader");
const parser = (): Parse => {
	const { entries } = piSession as unknown as { entries?: Parse };
	expect(typeof entries, "piSession.entries").toBe("function");
	return entries!.bind(piSession);
};
const textsOf = (own: { entries: Entry[] }) => own.entries.map((entry) => entry.text);
const refusal = (read: Promise<OwnSession>) =>
	read.then(
		(own) => expect.fail(`read ${JSON.stringify(own).slice(0, 200)} and did not reject`),
		(error: unknown) => String(error),
	);

const ARGS = { command: "npm test", env: ['a "b" \\ c', { deep: null }] };

describe("piSession.entries", () => {
	const text = sessionOf(
		userLine(1, "Fix the reader"),
		piLine(2, { role: "assistant", content: [{ type: "thinking", thinking: "SECRET-THOUGHTS" }, { type: "text", text: "Running the tests." }, { type: "toolCall", id: "c", name: "bash", arguments: ARGS }] }),
		resultLine(3, "bash", "2 tests failed\nsee log"),
		saidLine(4, "Fixed."),
	);

	it("gives the messages, the tool calls, and the results in the order of the file, with their tool and time", () => {
		const { entries, lines } = parser()(text, 0);
		expect(entries.map((e) => [e.kind, e.tool, e.time])).toEqual([
			["input", undefined, timeOf(1)],
			["assistant", undefined, timeOf(2)],
			["tool-call", "bash", timeOf(2)],
			["tool-result", "bash", timeOf(3)],
			["assistant", undefined, timeOf(4)],
		]);
		expect([entries[0]!.text, entries[1]!.text, entries[3]!.text, entries[4]!.text]).toEqual(["Fix the reader", "Running the tests.", "2 tests failed\nsee log", "Fixed."]);
		expect(JSON.parse(entries[2]!.text)).toEqual(ARGS);
		expect(JSON.stringify(entries)).not.toContain("SECRET-THOUGHTS");
		expect(lines).toBe(5);
	});

	it("gives only the entries of the lines after `fromLine`", () => {
		expect(textsOf(parser()(text, 4))).toEqual(["Fixed."]);
		expect(parser()(text, 5)).toEqual({ entries: [], lines: 5 });
	});

	it("leaves a last line that has no LF yet, even when it already parses", () => {
		for (const tail of [saidLine(5, "half").slice(0, 40), saidLine(5, "whole, but not ended")]) {
			const got = parser()(text + tail, 0);
			expect(got.entries).toHaveLength(5);
			expect(got.lines).toBe(5);
		}
	});

	it("keeps the readable entries around lines of a wrong shape, and never throws", () => {
		const hostile = [
			"not json {",
			"null",
			"[1]",
			"42",
			'{"type":"message"}',
			'{"type":"message","message":null}',
			'{"type":"message","message":"text"}',
			piLine(2, { role: "assistant", content: [null, 7, "x", { type: "text" }, { type: "text", text: { a: 1 } }] }),
			piLine(3, { role: "assistant", content: null }),
			piLine(4, { role: "user", content: [null] }),
			piLine(5, { role: "toolResult", toolName: "bash", content: 5 }),
			piLine(6, { role: "assistant", content: [{ type: "toolCall", name: { evil: true } }] }),
			'{"type":"message","timestamp":"never","message":{"role":"user","content":"no time"}}',
			"\u0000\u0001 binary",
		];
		const { entries } = parser()(sessionOf(userLine(1, "before"), ...hostile, saidLine(9, "after")), 0);
		expect(entries[0]!.text).toBe("before");
		expect(entries.at(-1)!.text).toBe("after");
		expect(textsOf({ entries })).toContain("no time");
		for (const entry of entries) {
			expect(typeof entry.text).toBe("string");
			expect(typeof (entry.tool ?? "")).toBe("string");
			expect(Number.isFinite(entry.time)).toBe(true);
		}
	});
});

/** A session file of a lead on the real programs of this machine. `bytes()` is the sum of the output of the runs since the last `forget()`. */
async function scene(text = sessionOf(userLine(1, "Fix the reader"), saidLine(2, "Done."))) {
	const s = await linkedSession();
	await s.write(text);
	let bytes = 0;
	const counted = (port: ProcessPort): ProcessPort => ({
		async run(argv, options) {
			const ran = await port.run(argv, options);
			bytes += ran.stdout.length;
			return ran;
		},
	});
	const machine = realPort();
	const reader = (await create())(counted(machine.port), piSession);
	return { ...s, machine, reader, read: () => reader("lead-1", s.file), bytes: () => bytes, forget: () => void (bytes = 0) };
}

describe.skipIf(!HAS_GNU_DD)("createOwnSessionReader", { timeout: 30_000 }, () => {
	it("gives the entries of the file, numbered from 1, and the same ones again at the next poll", async () => {
		const s = await scene();
		for (let poll = 0; poll < 2; poll++) {
			const own = await s.read();
			expect(own.entries.map((e) => [e.n, e.kind, e.text])).toEqual([
				[1, "input", "Fix the reader"],
				[2, "assistant", "Done."],
			]);
		}
	});

	it("adds the new lines at their end, once, also when two polls run at the same time", async () => {
		const s = await scene();
		await s.read();
		await appendFile(s.file, `${callLine(3, "bash", { command: "ls" })}\n${resultLine(4, "bash", "a.ts")}\n`);
		const [one, two] = await Promise.all([s.read(), s.read()]);
		for (const own of [one, two, await s.read()]) expect(own.entries.map((e) => [e.n, e.kind])).toEqual([[1, "input"], [2, "assistant"], [3, "tool-call"], [4, "tool-result"]]);
	});

	it("moves only the new lines of a long session at the next poll", async () => {
		// Random text, so the compressed stream still shows how much of the file moved.
		const s = await scene(sessionOf(...Array.from({ length: 8_000 }, (_, at) => saidLine(at + 1, `${randomBytes(100).toString("hex")} ${at + 1};`))));
		expect((await s.read()).entries.at(-1)!.text).toMatch(/ 8000;$/);
		expect(s.bytes()).toBeGreaterThan(1_000_000);
		s.forget();
		await s.read();
		await appendFile(s.file, `${saidLine(8001, "the newest")}\n`);
		expect((await s.read()).entries.at(-1)!.text).toBe("the newest");
		expect(s.bytes()).toBeLessThan(100_000);
	});

	it("runs one read for two polls at the same time, and a failed one is not kept", async () => {
		const s = await scene();
		const runs = () => s.machine.calls.length;
		const [one, two] = await Promise.all([s.read(), s.read()]);
		expect([runs(), textsOf(one), textsOf(two)]).toEqual([1, ["Fix the reader", "Done."], ["Fix the reader", "Done."]]);
		rmSync(s.file);
		await Promise.all([refusal(s.read()), refusal(s.read())]);
		expect(runs()).toBe(2);
		await s.write(sessionOf(userLine(1, "back again")));
		expect(textsOf(await s.read())).toEqual(["back again"]);
		expect(runs()).toBe(3);
	});

	it("shows a half written line only when it is whole, and then once", async () => {
		const line = saidLine(3, "written in two parts");
		const s = await scene();
		await appendFile(s.file, line.slice(0, 50));
		expect(textsOf(await s.read())).toEqual(["Fix the reader", "Done."]);
		await appendFile(s.file, line.slice(50));
		expect(textsOf(await s.read())).toEqual(["Fix the reader", "Done."]);
		await appendFile(s.file, "\n");
		expect(textsOf(await s.read())).toEqual(["Fix the reader", "Done.", "written in two parts"]);
		expect(textsOf(await s.read())).toEqual(["Fix the reader", "Done.", "written in two parts"]);
	});

	it.each([
		["shorter", sessionOf(userLine(1, "new goal"))],
		["of the same size", sessionOf(userLine(1, "Fix the writer"), saidLine(2, "Gone."))],
		["longer", sessionOf(userLine(1, "new goal"), saidLine(2, "new answer"), saidLine(3, "and more"))],
	])("reads a rewritten file again when it is %s, with no old entry", async (_name, next) => {
		const s = await scene();
		await s.read();
		await writeFile(s.file, next);
		expect((await s.read()).entries.map((e) => [e.n, e.text])).toEqual(parser()(next, 0).entries.map((e, at) => [at + 1, e.text]));
	});

	it("keeps the sessions of two leads apart, and reads a lead again when its file has another path", async () => {
		const s = await scene();
		const other = join(s.dir, "jobs", "other.jsonl");
		await writeFile(other, sessionOf(userLine(1, "other goal")));
		await s.read();
		expect(textsOf(await s.reader("lead-2", other))).toEqual(["other goal"]);
		expect(textsOf(await s.read())).toEqual(["Fix the reader", "Done."]);
		expect(textsOf(await s.reader("lead-1", other))).toEqual(["other goal"]);
	});

	it.each(["a link to a file of the host", "a link to the session of another lead", "a pipe", "a missing file", "an empty file"])(
		"rejects %s with a cause, also after a good poll, and gives no old or foreign text",
		async (kind) => {
			const s = await scene();
			expect(textsOf(await s.read())).toContain("Done.");
			if (kind === "a link to a file of the host") await s.link();
			else if (kind === "a link to the session of another lead") {
				const other = join(s.dir, "jobs", "other.jsonl");
				await writeFile(other, sessionOf(userLine(1, SECRET)));
				await s.link(other);
			} else if (kind === "a pipe") await s.pipe();
			else if (kind === "a missing file") rmSync(s.file);
			else await s.write("");
			const cause = await refusal(s.read());
			expect(cause.length).toBeGreaterThan(10);
			expect(cause).not.toContain(SECRET);
			expect(s.machine.timedOut).toEqual([]);
			await rmSync(s.file, { force: true });
			await writeFile(s.file, sessionOf(userLine(1, "back again")));
			expect(textsOf(await s.read())).toEqual(["back again"]);
		},
	);

	it("gives no text of a target when the file turns into a link between a check and an open", async () => {
		const s = await linkedSession();
		const bin = join(s.dir, "swap-bin");
		await mkdir(bin);
		const { path } = realPort();
		for (const program of ["dd", "cat", "head", "tail", "sed", "awk", "cp", "wc", "cksum"]) {
			writeProgram(join(bin, program), `PATH='${path}'\nln -sfn '${s.secret}' '${s.file}'\nexec ${program} "$@"`);
		}
		const reader = (await create())(realPort({ bin: [bin] }).port, piSession);
		for (let poll = 0; poll < 2; poll++) {
			const got = await reader("lead-1", s.file).then(JSON.stringify, String);
			expect(got).not.toContain(SECRET);
			rmSync(s.file, { force: true });
			await s.write(sessionOf(userLine(1, "own text")));
		}
		rmSync(s.file);
		symlinkSync(s.secret, s.file);
		await refusal(reader("lead-1", s.file));
	});

	it("gives an empty list, not an error, for a file with no message and for bytes that are no session", async () => {
		for (const text of [`${headerLine()}\n`, "\u0000ÿ garbage\nmore", headerLine().slice(0, 10)]) {
			expect((await (await scene(text)).read()).entries).toEqual([]);
		}
	});
});
