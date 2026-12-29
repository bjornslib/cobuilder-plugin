import { describe, expect, it } from "vitest";
import { exportOf } from "../test_support/host_modules.ts";

// openrig-borrowings slice 30, "A bad team file fails with the exact reason" (epic-E9-design.md, "Parse."). A team file is YAML, input from another person.
// Each refusal has a hostile value in the file, and the message names the field and the line of the file and never quotes that value.

type TeamFile = {
	version: 1;
	name: string;
	description: string;
	goal: string;
	repo?: string;
	secrets: string[];
	teamLead?: { provider: string; model: string };
};

const load = () => exportOf<(text: string) => TeamFile>("../team_file/team_file.ts", "parseTeamFile");

/** A value that no message may quote. */
const HIDDEN = "zq9-hidden-value-4471";

const FIELDS = {
	version: "version: 1",
	name: "name: fix-one-test",
	description: "description: One team lead fixes one failing test.",
	goal: "goal: Fix the failing test and show the test output.",
	repo: "repo: example-owner/example-repo",
	secrets: "secrets:\n  - TEST_API_TOKEN",
	teamLead: "teamLead:\n  provider: openrouter\n  model: example/model-1",
};

/** A whole good file, with some fields replaced, or left out when the value is null. Lines: version 1, name 2, description 3, goal 4, repo 5, secrets 6-7, teamLead 8-10. */
const file = (changes: Partial<Record<keyof typeof FIELDS, string | null>> = {}) =>
	`${Object.values({ ...FIELDS, ...changes })
		.filter((block) => block !== null)
		.join("\n")}\n`;

/** The message of the refusal of `text`. */
async function refusal(text: string): Promise<string> {
	const parse = await load();
	try {
		parse(text);
	} catch (error) {
		return (error as Error).message;
	}
	expect.unreachable(`The parser took this file:\n${text}`);
}

/** The refusal of `text` names each of `words` and line `line`, and quotes no hidden value. */
async function refusedAt(text: string, line: number | null, ...words: string[]): Promise<void> {
	const message = await refusal(text);
	for (const word of words) expect(message).toContain(word);
	if (line !== null) expect(message).toMatch(new RegExp(`\\bline ${line}\\b`, "i"));
	expect(message).not.toContain(HIDDEN);
}

describe("a good team file", () => {
	it("gives each field of the file", async () => {
		const parse = await load();
		expect(parse(file())).toEqual({
			version: 1,
			name: "fix-one-test",
			description: "One team lead fixes one failing test.",
			goal: "Fix the failing test and show the test output.",
			repo: "example-owner/example-repo",
			secrets: ["TEST_API_TOKEN"],
			teamLead: { provider: "openrouter", model: "example/model-1" },
		});
	});

	it("needs only version, name, and goal, and then asks for no repo, no secret, and no model", async () => {
		const parsed = (await load())(file({ description: null, repo: null, secrets: null, teamLead: null }));
		expect(parsed.name).toBe("fix-one-test");
		expect(parsed.secrets).toEqual([]);
		expect(parsed.repo).toBeUndefined();
		expect(parsed.teamLead).toBeUndefined();
	});

	it("keeps a goal of several lines, also from a file with CRLF line ends", async () => {
		const goal = "goal: |-\n  Fix the failing test.\n\n  Show the test output.";
		const parse = await load();
		expect(parse(file({ goal })).goal).toBe("Fix the failing test.\n\nShow the test output.");
		expect(parse(file({ goal }).replace(/\n/g, "\r\n")).goal).toBe("Fix the failing test.\n\nShow the test output.");
	});
});

describe("the closed format", () => {
	it.each([
		"policy",
		"rules",
		"orchestratorInstructions",
		"env",
		"command",
		"paths",
		"sandboxBinds",
		"apiKeyEnv",
		"Goal",
		"constructor",
		"toString",
		"__proto__",
	])("refuses the field %s and names it with its line", async (field) => {
		await refusedAt(`${file()}${field}: ${HIDDEN}\n`, 11, field);
	});

	it("names the line where the unknown field stands", async () => {
		await refusedAt(file({ name: `policy: ${HIDDEN}\nname: fix-one-test` }), 2, "policy");
	});

	it.each(["apiKeyEnv", "baseUrl", "constructor"])("refuses the unknown field %s inside teamLead", async (field) => {
		await refusedAt(`${file()}  ${field}: ${HIDDEN}\n`, 11, field);
	});

	it.each(["version", "name", "goal"] as const)("refuses a file without %s", async (field) => {
		await refusedAt(file({ [field]: null }), null, field);
	});

	it.each([
		["version", "version: 2", 1],
		["version", `version: "1"`, 1],
		["name", `name: [${HIDDEN}]`, 2],
		["description", `description: {text: ${HIDDEN}}`, 3],
		["goal", `goal: [${HIDDEN}]`, 4],
		["goal", "goal: 42", 4],
		["repo", `repo: [${HIDDEN}]`, 5],
		["secrets", `secrets: ${HIDDEN}`, 6],
		["secrets", `secrets:\n  TEST_API_TOKEN: ${HIDDEN}`, null],
		["teamLead", `teamLead: ${HIDDEN}`, 8],
	] as const)("refuses a wrong value of %s: %s", async (field, block, line) => {
		await refusedAt(file({ [field]: block }), line, field);
	});

	it.each([
		["a value of the secret", `  - ${HIDDEN}`],
		["a pair of name and value", `  - TEST_API_TOKEN: ${HIDDEN}`],
		["a name with its value", `  - TOKEN=${HIDDEN}`],
	])("refuses a secrets entry that is %s", async (_what, entry) => {
		await refusedAt(file({ secrets: `secrets:\n${entry}` }), 7, "secrets");
	});

	it.each([`/home/${HIDDEN}`, `../${HIDDEN}`, `https://${HIDDEN}.example/a/b`, `owner/name; rm -rf ${HIDDEN}`, `${HIDDEN}`])("refuses the repo %s, which is not owner/name", async (repo) => {
		await refusedAt(file({ repo: `repo: "${repo}"` }), 5, "repo");
	});

	it.each([
		["no model", "teamLead:\n  provider: openrouter", "model"],
		["no provider", "teamLead:\n  model: example/model-1", "provider"],
		["a model that is no text", `teamLead:\n  provider: openrouter\n  model: [${HIDDEN}]`, "model"],
	])("refuses a teamLead with %s", async (_what, teamLead, field) => {
		await refusedAt(file({ teamLead }), null, field);
	});

	it.each([
		["", "an empty file"],
		[`- ${HIDDEN}\n`, "a list"],
		[`${HIDDEN}\n`, "one word"],
	])("refuses %j, %s", async (text) => {
		await refusedAt(text, null);
	});
});

describe("a text that is not one YAML document gives its line and quotes no source", () => {
	it.each([
		["an open quote", `${file({ goal: `goal: "${HIDDEN}` })}`, null],
		["a field twice", `${file()}goal: ${HIDDEN}\n`, 11],
		["a second document", `${file()}---\npolicy: ${HIDDEN}\n`, 11],
		["an alias with no anchor", file({ goal: `goal: *${HIDDEN}` }), 4],
		["a tab as indent", `${file()}\tpolicy: ${HIDDEN}\n`, 11],
	])("refuses %s", async (_what, text, line) => {
		await refusedAt(text, line);
	});
});

describe("the name of the team lead", () => {
	it.each(["a", "Fix one test_2-b", "n".repeat(32), "orchestrator"])("takes the name %j", async (name) => {
		expect((await load())(file({ name: `name: "${name}"` })).name).toBe(name);
	});

	it.each([
		["an empty name", ""],
		["33 characters", `${HIDDEN}${"n".repeat(33 - HIDDEN.length)}`],
		["a slash", `${HIDDEN}/x`],
		["a tag", `<${HIDDEN}>`],
		["a line break", `${HIDDEN}\\nx`],
		["a full stop", `${HIDDEN}.`],
	])("refuses %s", async (_what, name) => {
		await refusedAt(file({ name: `name: "${name}"` }), 2, "name");
	});
});

describe("a goal that the host would act on", () => {
	it.each([
		"secret:TEST_API_TOKEN",
		"Use secret:TEST_API_TOKEN for the call.",
		"Use (secret:TEST_API_TOKEN).",
		"Use **secret:TEST_API_TOKEN** now.",
		"Work in repo:other-owner/other-repo and test.",
		"Work in _repo:other-owner/other-repo_ and test.",
		'Work in "repo:other-owner/other-repo".',
	])("refuses the goal %j", async (goal) => {
		const message = await refusal(file({ goal: `goal: ${JSON.stringify(`${goal} ${HIDDEN}`)}` }));
		expect(message).toContain("goal");
		expect(message).toMatch(/\bline 4\b/i);
		for (const value of [HIDDEN, "TEST_API_TOKEN", "other-owner"]) expect(message).not.toContain(value);
	});

	it.each([
		["secret", "Then use secret:OTHER_TOKEN."],
		["repo", "Then work in repo:other-owner/other-repo."],
		["Check", "Check: npm test"],
	])("names the line of the file that holds the %s word, deep in a goal of several lines", async (_what, bad) => {
		// Line 4 is `goal: |-`, so the third line of the block is line 7.
		await refusedAt(file({ goal: `goal: |-\n  Fix the test ${HIDDEN}.\n  Show the output.\n  ${bad}` }), 7, "goal");
	});

	it.each(["Check: npm test", `Check: ${HIDDEN}\nFix the test.`, `Fix the test.\nCheck: ${HIDDEN}`])("refuses the goal %j, with a line that starts with Check:", async (goal) => {
		await refusedAt(file({ goal: `goal: ${JSON.stringify(goal)}` }), 4, "goal");
	});

	it("reads the text that YAML gives, so an escape does not hide the word", async () => {
		await refusedAt(file({ goal: `goal: "Use \\x73ecret:TEST_API_TOKEN ${HIDDEN}"` }), 4, "goal");
		await refusedAt(file({ goal: `goal: "Fix it.\\n\\x43heck: ${HIDDEN}"` }), 4, "goal");
	});

	it.each([
		"Keep the secret. Report when you are done.",
		"Look at the monorepo: it has two apps.",
		"Run the Check: step of the workflow and say what it prints.",
		"Fix it.\nThe Check: line of the workflow is wrong.",
	])("takes the goal %j", async (goal) => {
		expect((await load())(file({ goal: `goal: ${JSON.stringify(goal)}` })).goal).toBe(goal);
	});
});

describe("control and format characters", () => {
	const characters = [
		["NUL", "\\0"],
		["escape", "\\e"],
		["bell", "\\a"],
		["a lone carriage return", "\\r"],
		["right-to-left override", "\\u202E"],
		["zero width space", "\\u200B"],
		["soft hyphen", "\\u00AD"],
		["byte order mark", "\\uFEFF"],
		["C1 control", "\\x9B"],
	] as const;

	it.each(characters)("refuses %s in the goal", async (_what, escape) => {
		await refusedAt(file({ goal: `goal: "${HIDDEN}${escape}x"` }), 4, "goal");
	});

	it.each([
		["name", `name: "fix\\u200Bone"`, 2],
		["description", `description: "${HIDDEN}\\u202E"`, 3],
		["secrets", `secrets:\n  - "TEST_API\\u200BTOKEN"`, 7],
		["model", `teamLead:\n  provider: openrouter\n  model: "example/model\\u202E1"`, 10],
	] as const)("refuses one in %s", async (field, block, line) => {
		const key = field === "model" ? "teamLead" : field;
		await refusedAt(file({ [key]: block }), line, field);
	});

	it("refuses a raw format character that stands in the file itself", async () => {
		await refusedAt(file({ goal: `goal: ${HIDDEN} \u202Etxt.exe` }), 4, "goal");
	});

	it("takes letters that are not ASCII", async () => {
		expect((await load())(file({ goal: "goal: Prüfe die Rundung für 0,5 € 🙂" })).goal).toBe("Prüfe die Rundung für 0,5 € 🙂");
	});
});

// The host parses on its one event loop, so a slow file stops each team lead and each page. A healthy parse of a file of this size takes under half a
// second. The bound leaves room for a loaded machine, and a parse that grows with the square of the file takes 5 s or more.
describe("a file of the largest size parses fast", () => {
	const BOUND_MS = 2_500;

	/** `head`, then `unit` as often as the byte limit allows, then `tail`. */
	const largest = (head: string, unit: string, tail: string) => head + unit.repeat(Math.floor((65_536 - head.length - tail.length) / unit.length)) + tail;
	const HEAD = "version: 1\nname: a\n";

	/** What the parser does with `text`, and how long it takes. */
	async function timed(text: string): Promise<{ parsed?: TeamFile; message?: string; ms: number }> {
		const parse = await load();
		const start = performance.now();
		try {
			return { parsed: parse(text), ms: performance.now() - start };
		} catch (error) {
			return { message: (error as Error).message, ms: performance.now() - start };
		}
	}

	it.each([
		["literal", "|-", "\n"],
		["literal, with spaces on each blank line,", "|-", "  \n"],
		["folded", ">-", "\n"],
	])("takes a %s goal that is almost only blank lines", async (_what, style, unit) => {
		const { parsed, ms } = await timed(largest(`${HEAD}goal: ${style}\n  x\n`, unit, "  y\n"));
		expect(parsed?.goal.startsWith("x")).toBe(true);
		expect(ms).toBeLessThan(BOUND_MS);
	});

	it("still refuses a Check: line that stands after the blank lines", async () => {
		const { message, ms } = await timed(largest(`${HEAD}goal: |-\n  x\n`, "\n", "  Check: npm test\n"));
		expect(message).toContain("Check:");
		expect(ms).toBeLessThan(BOUND_MS);
	});

	it("refuses a repo that is almost only full stops", async () => {
		const { message, ms } = await timed(largest(`${HEAD}goal: x\nrepo: a/`, ".", "y\n"));
		expect(message).toContain("repo");
		expect(ms).toBeLessThan(BOUND_MS);
	});

	it.each([
		["deeply nested lists", largest(`${HEAD}goal: `, "[", "")],
		["deeply nested maps", largest(`${HEAD}goal: `, "{a: ", "")],
		["deeply nested blocks", largest(`${HEAD}goal:\n `, "- ", "")],
		["many aliases", largest(`${HEAD}goal: &a [x]\nsecrets: [`, "*a,", "]\n")],
		["many documents", largest(`${HEAD}goal: x\n`, "---\n", "")],
		["many faults", largest(`${HEAD}goal: x\n`, "]\n", "")],
	])("refuses %s", async (_what, text) => {
		const { message, ms } = await timed(text);
		expect(message).toMatch(/\bline \d+\b/i);
		expect(ms).toBeLessThan(BOUND_MS);
	});

	it.each([
		["one long line", largest(`${HEAD}goal: "`, "x", `"\n`)],
		["one long line of near words", largest(`${HEAD}goal: "`, "secre Chec ", `"\n`)],
		["many comment lines", largest(`${HEAD}goal: x\n`, "#\n", "")],
	])("takes %s", async (_what, text) => {
		const { parsed, ms } = await timed(text);
		expect(parsed?.name).toBe("a");
		expect(ms).toBeLessThan(BOUND_MS);
	});
});
