// openrig-borrowings slice 25: `GET /api/conversation/<id>?src=own&after=<n>` on a real host, with a real vault redactor and real programs.
//
// Contract: status 200 with `{ entries, note?, error? }`. `entries` are the newest 500 entries at most, with `n` from the start of the session, and then
// only those after `after`. `note` says that older entries are left out. `error` says why the file was not read, and then `entries` is empty. Each text,
// and each tool name, goes through the redact function of the page. An id that is no team lead gives 404.
import { rm, symlink, writeFile, appendFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { entriesOf } from "../test_support/conversation_view_scene.ts";
import { SECRET, sessionWith } from "../test_support/linked_session.ts";
import { callLine, manySaid, resultLine, saidLine, sessionOf, userLine } from "../test_support/own_session_file.ts";
import { ownSessionScene } from "../test_support/own_session_scene.ts";
import { HAS_GNU_DD, makePipe } from "../test_support/real_machine.ts";
import { scriptedHarness, scriptedSession } from "../test_support/scripted_harness.ts";

const VAULT = { API_KEY: "sk-own-PLAIN-0123456789", DB_PASSWORD: 'pa"ss\\word\nsecond-line-9f3a' };
/** A value as it is, and as it sits inside a JSON string. */
const formsOf = (value: string) => [value, JSON.stringify(value).slice(1, -1)];

const simple = sessionOf(userLine(1, "Fix the reader"), saidLine(2, "Done."));

describe.skipIf(!HAS_GNU_DD)("the own session route", { timeout: 60_000 }, () => {
	it("gives the own entries of the lead in order, and only those after `after`", async () => {
		const s = await ownSessionScene([sessionOf(userLine(1, "Fix the reader"), callLine(2, "bash", { command: "npm test" }), resultLine(3, "bash", "ok"), saidLine(4, "Done."))]);
		const { entries, note, error } = await s.own();
		expect(entries.map((e) => [e.n, e.kind, e.tool])).toEqual([[1, "input", undefined], [2, "tool-call", "bash"], [3, "tool-result", "bash"], [4, "assistant", undefined]]);
		expect([note, error]).toEqual([undefined, undefined]);
		expect((await s.own("team-lead-1", 2)).entries.map((e) => e.n)).toEqual([3, 4]);
	});

	it("leaves the route without src=own on the lead thread", async () => {
		const s = await ownSessionScene([simple]);
		expect(JSON.stringify(await entriesOf(s.base, "team-lead-1"))).not.toContain("Done.");
		expect((await s.own()).entries.map((e) => e.text)).toContain("Done.");
	});

	it("needs the page token", async () => {
		const s = await ownSessionScene([simple]);
		const path = "/api/conversation/team-lead-1?src=own";
		const refused = await s.get(path, "wrong-token-000000000000000");
		expect(refused.status).toBe(401);
		expect(await refused.text()).not.toContain("Done.");
		expect(await (await s.get(path)).text()).toContain("Done.");
	});

	it("gives 404 and no session for the orchestrator, an unknown id, and a path as id", async () => {
		const s = await ownSessionScene([simple]);
		expect((await s.own()).entries).toHaveLength(2);
		for (const id of [s.host.orchestratorId, "team-lead-9", "../team-lead-1", s.files[0]!]) {
			const res = await s.get(`/api/conversation/${encodeURIComponent(id)}?src=own`);
			expect(res.status, id).toBe(404);
			expect(await res.text(), id).not.toContain("Done.");
		}
	});

	it("gives each lead its own session only", async () => {
		const s = await ownSessionScene([sessionOf(userLine(1, "goal of one")), sessionOf(userLine(1, "goal of two"))]);
		for (const [id, text] of [["team-lead-1", "goal of one"], ["team-lead-2", "goal of two"], ["team-lead-1", "goal of one"]]) {
			expect((await s.own(id)).entries.map((e) => e.text), id).toEqual([text]);
		}
	});

	it("redacts each vault value in messages, tool arguments, tool results, and tool names", async () => {
		const [key, password] = Object.values(VAULT) as [string, string];
		const tail = "y".repeat(100_000);
		const s = await ownSessionScene(
			[
				sessionOf(
					userLine(1, `use ${key} and ${password}`),
					saidLine(2, `I read ${password}`),
					callLine(3, "bash", { command: `curl -H ${key}`, nested: [{ password }], [key]: 1 }),
					resultLine(4, "bash", `${tail} ${key}`),
					callLine(5, `tool-${key}`, {}),
				),
			],
			{ vault: VAULT },
		);
		const { entries } = await s.own();
		expect(entries).toHaveLength(5);
		const shown = entries.flatMap((e) => [e.text, e.tool ?? ""]).join("\n");
		for (const form of [...formsOf(key), ...formsOf(password)]) expect(shown, form).not.toContain(form);
		for (const form of ["second-line-9f3a", "PLAIN-0123456789"]) expect(shown).not.toContain(form);
		expect(entries[0]!.text).toContain("use [secret:API_KEY] and [secret:DB_PASSWORD]");
		expect(entries[1]!.text).toContain("I read [secret:DB_PASSWORD]");
		expect(entries[2]!.text).toContain("curl -H [secret:API_KEY]");
		expect(entries[2]!.text).toContain("[secret:DB_PASSWORD]");
		expect(entries[3]!.text).toBe(`${tail} [secret:API_KEY]`);
		expect(entries[4]!.tool).toBe("tool-[secret:API_KEY]");
	});

	it("redacts at each poll with what the redactor knows then, also the entries that it read before", async () => {
		const hidden: string[] = [];
		const s = await ownSessionScene([simple], { redact: (text) => hidden.reduce((kept, word) => kept.replaceAll(word, "[x]"), text) });
		expect((await s.own()).entries.map((e) => e.text)).toEqual(["Fix the reader", "Done."]);
		hidden.push("reader");
		expect((await s.own()).entries.map((e) => e.text)).toEqual(["Fix the [x]", "Done."]);
	});

	it.each(["a link to a file of the host", "a link to the session of another lead", "a pipe", "a missing file"])(
		"gives the cause for %s, with no entry and no text of a target, and the other lead still reads",
		async (kind) => {
			const s = await ownSessionScene([simple, sessionOf(userLine(1, "goal of two"))]);
			expect((await s.own()).entries).toHaveLength(2);
			const file = s.files[0]!;
			await rm(file);
			const host = `${s.dir}/host-env`;
			await writeFile(host, sessionWith(SECRET));
			if (kind === "a link to a file of the host") await symlink(host, file);
			if (kind === "a link to the session of another lead") await symlink(s.files[1]!, file);
			if (kind === "a pipe") makePipe(file);
			const body = await s.own();
			expect(body.entries).toEqual([]);
			expect(body.error?.length).toBeGreaterThan(10);
			expect(JSON.stringify(body)).not.toContain(SECRET);
			expect(JSON.stringify(body)).not.toContain("goal of two");
			expect((await s.own("team-lead-2")).entries.map((e) => e.text)).toEqual(["goal of two"]);
		},
	);

	it("gives the whole lines of a session that the lead still writes", async () => {
		const s = await ownSessionScene([simple]);
		await appendFile(s.files[0]!, saidLine(3, "half").slice(0, 60));
		const body = await s.own();
		expect(body.entries.map((e) => e.text)).toEqual(["Fix the reader", "Done."]);
		expect(body.error).toBeUndefined();
	});

	it("gives the newest 500 entries of a longer session, with a note, and all of one with 500", async () => {
		const s = await ownSessionScene([manySaid(1200), manySaid(500)]);
		const long = await s.own();
		expect(long.entries.map((e) => e.n)).toEqual(Array.from({ length: 500 }, (_, at) => 701 + at));
		expect(long.entries[0]!.text).toBe("step 701;");
		expect(long.note).toMatch(/500|newest/i);
		expect((await s.own("team-lead-1", 1198)).entries.map((e) => e.n)).toEqual([1199, 1200]);
		const whole = await s.own("team-lead-2");
		expect(whole.entries).toHaveLength(500);
		expect(whole.note).toBeUndefined();
	});

	// The poll limit of the design: one poll of an open own session ends within 2 seconds on a session file of 10 MB.
	it("reads a session file of 10 MB within the poll limit", async () => {
		const huge = manySaid(5_000, "z".repeat(2_000));
		expect(huge.length).toBeGreaterThan(10_000_000);
		const s = await ownSessionScene([huge]);
		const times: number[] = [];
		for (let poll = 0; poll < 3; poll++) {
			const from = performance.now();
			const body = await s.own();
			times.push(performance.now() - from);
			expect(body.entries).toHaveLength(500);
			expect(body.note).toBeDefined();
		}
		console.log(`own session of ${huge.length} bytes: ${times.map(Math.round).join(", ")} ms per poll`);
		expect(Math.min(...times)).toBeLessThan(2_000);
	});

	it("takes the entries from the coding harness adapter of the host, which alone parses the file", async () => {
		const text = scriptedSession("/work/app", [{ id: "e1", role: "user", text: "scripted goal" }, { id: "e2", role: "assistant", text: "scripted answer" }]);
		const s = await ownSessionScene([text], { codingHarness: scriptedHarness });
		expect((await s.own()).entries.map((e) => [e.kind, e.text])).toEqual([["input", "scripted goal"], ["assistant", "scripted answer"]]);
	});
});
